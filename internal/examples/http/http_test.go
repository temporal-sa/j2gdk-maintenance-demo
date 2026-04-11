package http

import (
	"context"
	"fmt"
	"io"
	"net/http"
	"strings"
	"testing"

	"go.temporal.io/sdk/testsuite"
)

func TestHTTPGetActivityReturnsResponseBody(t *testing.T) {
	restoreClientFactory := httpClientFactory
	t.Cleanup(func() {
		httpClientFactory = restoreClientFactory
	})

	httpClientFactory = func() *http.Client {
		return &http.Client{
			Transport: roundTripFunc(func(request *http.Request) (*http.Response, error) {
				return &http.Response{
					StatusCode: http.StatusCreated,
					Body:       io.NopCloser(strings.NewReader("hello from temporal")),
					Header:     make(http.Header),
					Request:    request,
				}, nil
			}),
		}
	}

	output, err := HTTPGetActivity(context.Background(), HTTPRequestInput{URL: "https://example.test"})
	if err != nil {
		t.Fatalf("HTTPGetActivity returned error: %v", err)
	}

	if output.StatusCode != http.StatusCreated {
		t.Fatalf("expected status %d, got %d", http.StatusCreated, output.StatusCode)
	}

	if output.ResponseText != "hello from temporal" {
		t.Fatalf("expected response body to match, got %q", output.ResponseText)
	}
}

func TestHTTPWorkflowPropagatesActivityFailure(t *testing.T) {
	restoreClientFactory := httpClientFactory
	t.Cleanup(func() {
		httpClientFactory = restoreClientFactory
	})

	url := "https://unreachable.test"
	httpClientFactory = func() *http.Client {
		return &http.Client{
			Transport: roundTripFunc(func(request *http.Request) (*http.Response, error) {
				return nil, fmt.Errorf("dial failed")
			}),
		}
	}

	var suite testsuite.WorkflowTestSuite
	environment := suite.NewTestWorkflowEnvironment()
	environment.RegisterWorkflow(HTTPWorkflow)
	environment.RegisterActivity(HTTPGetActivity)

	environment.ExecuteWorkflow(HTTPWorkflow, HTTPRequestInput{URL: url})
	if !environment.IsWorkflowCompleted() {
		t.Fatalf("expected workflow to complete")
	}

	workflowErr := environment.GetWorkflowError()
	if workflowErr == nil {
		t.Fatalf("expected workflow error")
	}

	if !strings.Contains(workflowErr.Error(), "perform request") {
		t.Fatalf("expected request error, got %v", workflowErr)
	}
}

type roundTripFunc func(*http.Request) (*http.Response, error)

func (handler roundTripFunc) RoundTrip(request *http.Request) (*http.Response, error) {
	return handler(request)
}
