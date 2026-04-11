package crawler

import (
	"context"
	"fmt"
	"io"
	nethttp "net/http"
	"net/url"
	"sort"
	"strings"
	"time"

	"go.temporal.io/sdk/workflow"
	"golang.org/x/net/html"
)

var crawlerHTTPClientFactory = func() *nethttp.Client {
	return &nethttp.Client{Timeout: 15 * time.Second}
}

type CrawlerWorkflowInput struct {
	StartURL string `json:"startUrl"`
	MaxLinks int    `json:"maxLinks"`
}

type ParseLinksInput struct {
	URL string `json:"url"`
}

type ParseLinksOutput struct {
	SourceURL string   `json:"sourceUrl"`
	Links     []string `json:"links"`
}

type CrawlerWorkflowOutput struct {
	TotalLinksCrawled int      `json:"totalLinksCrawled"`
	LinksDiscovered   []string `json:"linksDiscovered"`
	DomainsDiscovered []string `json:"domainsDiscovered"`
}

func CrawlerWorkflow(ctx workflow.Context, input CrawlerWorkflowInput) (CrawlerWorkflowOutput, error) {
	if err := input.Validate(); err != nil {
		return CrawlerWorkflowOutput{}, err
	}

	ctx = workflow.WithActivityOptions(ctx, workflow.ActivityOptions{
		StartToCloseTimeout: 15 * time.Second,
	})

	queue := []string{input.StartURL}
	queuedOrVisited := map[string]struct{}{
		input.StartURL: {},
	}
	discoveredLinks := make(map[string]struct{})
	discoveredDomains := make(map[string]struct{})
	totalLinksCrawled := 0

	for len(queue) > 0 && totalLinksCrawled < input.MaxLinks {
		batchSize := min(len(queue), input.MaxLinks-totalLinksCrawled)
		currentBatch := append([]string(nil), queue[:batchSize]...)
		queue = queue[batchSize:]

		futures := make([]workflow.Future, 0, len(currentBatch))
		for _, link := range currentBatch {
			futures = append(futures, workflow.ExecuteActivity(ctx, ParseLinksActivity, ParseLinksInput{
				URL: link,
			}))
		}

		totalLinksCrawled += len(currentBatch)

		for _, future := range futures {
			var output ParseLinksOutput
			if err := future.Get(ctx, &output); err != nil {
				return CrawlerWorkflowOutput{}, err
			}

			for _, link := range output.Links {
				if _, seen := queuedOrVisited[link]; seen {
					continue
				}

				queuedOrVisited[link] = struct{}{}
				discoveredLinks[link] = struct{}{}
				queue = append(queue, link)

				parsed, err := url.Parse(link)
				if err == nil && parsed.Host != "" {
					discoveredDomains[parsed.Host] = struct{}{}
				}
			}
		}
	}

	return CrawlerWorkflowOutput{
		TotalLinksCrawled: totalLinksCrawled,
		LinksDiscovered:   sortedKeys(discoveredLinks),
		DomainsDiscovered: sortedKeys(discoveredDomains),
	}, nil
}

func ParseLinksActivity(ctx context.Context, input ParseLinksInput) (ParseLinksOutput, error) {
	if err := input.Validate(); err != nil {
		return ParseLinksOutput{}, err
	}

	request, err := nethttp.NewRequestWithContext(ctx, nethttp.MethodGet, input.URL, nil)
	if err != nil {
		return ParseLinksOutput{}, fmt.Errorf("build request: %w", err)
	}

	client := crawlerHTTPClientFactory()
	response, err := client.Do(request)
	if err != nil {
		return ParseLinksOutput{}, fmt.Errorf("fetch page: %w", err)
	}
	defer response.Body.Close()

	body, err := io.ReadAll(response.Body)
	if err != nil {
		return ParseLinksOutput{}, fmt.Errorf("read page: %w", err)
	}

	links, err := extractLinks(input.URL, string(body))
	if err != nil {
		return ParseLinksOutput{}, err
	}

	return ParseLinksOutput{
		SourceURL: input.URL,
		Links:     links,
	}, nil
}

func (input CrawlerWorkflowInput) Validate() error {
	if strings.TrimSpace(input.StartURL) == "" {
		return fmt.Errorf("startUrl is required")
	}

	if _, err := url.ParseRequestURI(input.StartURL); err != nil {
		return fmt.Errorf("invalid startUrl: %w", err)
	}

	if input.MaxLinks <= 0 {
		return fmt.Errorf("maxLinks must be greater than zero")
	}

	return nil
}

func (input ParseLinksInput) Validate() error {
	if strings.TrimSpace(input.URL) == "" {
		return fmt.Errorf("url is required")
	}

	if _, err := url.ParseRequestURI(input.URL); err != nil {
		return fmt.Errorf("invalid url: %w", err)
	}

	return nil
}

func extractLinks(baseURL string, rawHTML string) ([]string, error) {
	root, err := html.Parse(strings.NewReader(rawHTML))
	if err != nil {
		return nil, fmt.Errorf("parse html: %w", err)
	}

	base, err := url.Parse(baseURL)
	if err != nil {
		return nil, fmt.Errorf("parse base url: %w", err)
	}

	discovered := make(map[string]struct{})
	var walk func(*html.Node)
	walk = func(node *html.Node) {
		if node.Type == html.ElementNode && node.Data == "a" {
			for _, attr := range node.Attr {
				if attr.Key != "href" {
					continue
				}

				normalized, ok := normalizeLink(base, attr.Val)
				if ok {
					discovered[normalized] = struct{}{}
				}
			}
		}

		for child := node.FirstChild; child != nil; child = child.NextSibling {
			walk(child)
		}
	}

	walk(root)
	return sortedKeys(discovered), nil
}

func normalizeLink(base *url.URL, raw string) (string, bool) {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return "", false
	}

	parsed, err := url.Parse(raw)
	if err != nil {
		return "", false
	}

	resolved := base.ResolveReference(parsed)
	if resolved.Scheme != "http" && resolved.Scheme != "https" {
		return "", false
	}

	resolved.Fragment = ""
	return resolved.String(), true
}

func sortedKeys(values map[string]struct{}) []string {
	keys := make([]string, 0, len(values))
	for key := range values {
		keys = append(keys, key)
	}
	sort.Strings(keys)
	return keys
}

func min(left int, right int) int {
	if left < right {
		return left
	}

	return right
}
