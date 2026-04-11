package crawler

import (
	"context"
	"io"
	"net/http"
	"strings"
	"testing"

	"go.temporal.io/sdk/testsuite"
)

func TestParseLinksActivityExtractsAbsoluteLinks(t *testing.T) {
	restoreClientFactory := crawlerHTTPClientFactory
	t.Cleanup(func() {
		crawlerHTTPClientFactory = restoreClientFactory
	})

	crawlerHTTPClientFactory = func() *http.Client {
		return &http.Client{
			Transport: roundTripFunc(func(request *http.Request) (*http.Response, error) {
				body := `
					<html>
						<body>
							<a href="/child">child</a>
							<a href="https://example.com/docs">external</a>
							<a href="mailto:test@example.com">ignore</a>
						</body>
					</html>
				`
				return &http.Response{
					StatusCode: http.StatusOK,
					Body:       io.NopCloser(strings.NewReader(body)),
					Header:     make(http.Header),
					Request:    request,
				}, nil
			}),
		}
	}

	output, err := ParseLinksActivity(context.Background(), ParseLinksInput{URL: "https://crawler.test"})
	if err != nil {
		t.Fatalf("ParseLinksActivity returned error: %v", err)
	}

	if len(output.Links) != 2 {
		t.Fatalf("expected 2 links, got %d", len(output.Links))
	}

	expected := map[string]struct{}{
		"https://crawler.test/child": {},
		"https://example.com/docs":   {},
	}
	for _, link := range output.Links {
		if _, ok := expected[link]; !ok {
			t.Fatalf("unexpected link %q", link)
		}
	}
}

func TestCrawlerWorkflowDeduplicatesLinksAndHonorsMaxLinks(t *testing.T) {
	restoreClientFactory := crawlerHTTPClientFactory
	t.Cleanup(func() {
		crawlerHTTPClientFactory = restoreClientFactory
	})

	pages := map[string]string{
		"/start": `
			<a href="/a">a</a>
			<a href="/b">b</a>
		`,
		"/a": `
			<a href="/b">b</a>
			<a href="/c">c</a>
		`,
		"/b": `<a href="/c">c</a>`,
		"/c": `<p>done</p>`,
	}
	crawlerHTTPClientFactory = func() *http.Client {
		return &http.Client{
			Transport: roundTripFunc(func(request *http.Request) (*http.Response, error) {
				body := pages[request.URL.Path]
				statusCode := http.StatusOK
				if body == "" {
					statusCode = http.StatusNotFound
				}

				return &http.Response{
					StatusCode: statusCode,
					Body:       io.NopCloser(strings.NewReader(body)),
					Header:     make(http.Header),
					Request:    request,
				}, nil
			}),
		}
	}

	var suite testsuite.WorkflowTestSuite
	environment := suite.NewTestWorkflowEnvironment()
	environment.RegisterWorkflow(CrawlerWorkflow)
	environment.RegisterActivity(ParseLinksActivity)

	environment.ExecuteWorkflow(CrawlerWorkflow, CrawlerWorkflowInput{
		StartURL: "https://crawler.test/start",
		MaxLinks: 2,
	})
	if err := environment.GetWorkflowError(); err != nil {
		t.Fatalf("expected workflow success, got %v", err)
	}

	var result CrawlerWorkflowOutput
	if err := environment.GetWorkflowResult(&result); err != nil {
		t.Fatalf("get workflow result: %v", err)
	}

	if result.TotalLinksCrawled != 2 {
		t.Fatalf("expected 2 crawled links, got %d", result.TotalLinksCrawled)
	}

	expectedLinks := map[string]struct{}{
		"https://crawler.test/a": {},
		"https://crawler.test/b": {},
		"https://crawler.test/c": {},
	}
	if len(result.LinksDiscovered) != len(expectedLinks) {
		t.Fatalf("expected %d discovered links, got %d", len(expectedLinks), len(result.LinksDiscovered))
	}

	for _, link := range result.LinksDiscovered {
		if _, ok := expectedLinks[link]; !ok {
			t.Fatalf("unexpected discovered link %q", link)
		}
	}

	if len(result.DomainsDiscovered) != 1 {
		t.Fatalf("expected 1 discovered domain, got %d", len(result.DomainsDiscovered))
	}
}

type roundTripFunc func(*http.Request) (*http.Response, error)

func (handler roundTripFunc) RoundTrip(request *http.Request) (*http.Response, error) {
	return handler(request)
}
