package http

import (
	"context"
	"fmt"
	"io"
	nethttp "net/http"
	"net/url"
	"strings"
	"time"

	"go.temporal.io/sdk/workflow"
)

var httpClientFactory = func() *nethttp.Client {
	return &nethttp.Client{Timeout: 10 * time.Second}
}

type HTTPRequestInput struct {
	URL string `json:"url"`
}

type HTTPActivityOutput struct {
	URL          string `json:"url"`
	ResponseText string `json:"responseText"`
	StatusCode   int    `json:"statusCode"`
}

type HTTPWorkflowOutput struct {
	URL          string `json:"url"`
	ResponseText string `json:"responseText"`
	StatusCode   int    `json:"statusCode"`
}

func HTTPWorkflow(ctx workflow.Context, input HTTPRequestInput) (HTTPWorkflowOutput, error) {
	if err := input.Validate(); err != nil {
		return HTTPWorkflowOutput{}, err
	}

	ctx = workflow.WithActivityOptions(ctx, workflow.ActivityOptions{
		StartToCloseTimeout: 10 * time.Second,
	})

	var activityOutput HTTPActivityOutput
	if err := workflow.ExecuteActivity(ctx, HTTPGetActivity, input).Get(ctx, &activityOutput); err != nil {
		return HTTPWorkflowOutput{}, err
	}

	return HTTPWorkflowOutput{
		URL:          activityOutput.URL,
		ResponseText: activityOutput.ResponseText,
		StatusCode:   activityOutput.StatusCode,
	}, nil
}

func HTTPGetActivity(ctx context.Context, input HTTPRequestInput) (HTTPActivityOutput, error) {
	if err := input.Validate(); err != nil {
		return HTTPActivityOutput{}, err
	}

	request, err := nethttp.NewRequestWithContext(ctx, nethttp.MethodGet, input.URL, nil)
	if err != nil {
		return HTTPActivityOutput{}, fmt.Errorf("build request: %w", err)
	}

	client := httpClientFactory()
	response, err := client.Do(request)
	if err != nil {
		return HTTPActivityOutput{}, fmt.Errorf("perform request: %w", err)
	}
	defer response.Body.Close()

	body, err := io.ReadAll(response.Body)
	if err != nil {
		return HTTPActivityOutput{}, fmt.Errorf("read response body: %w", err)
	}

	return HTTPActivityOutput{
		URL:          input.URL,
		ResponseText: string(body),
		StatusCode:   response.StatusCode,
	}, nil
}

func (input HTTPRequestInput) Validate() error {
	if strings.TrimSpace(input.URL) == "" {
		return fmt.Errorf("url is required")
	}

	if _, err := url.ParseRequestURI(input.URL); err != nil {
		return fmt.Errorf("invalid url: %w", err)
	}

	return nil
}
