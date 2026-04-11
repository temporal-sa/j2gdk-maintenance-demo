package temporal

import (
	"github.com/your-org/temporal-go-template/internal/config"
	"go.temporal.io/sdk/client"
)

func Dial(cfg config.RuntimeConfig) (client.Client, error) {
	return client.Dial(client.Options{
		HostPort:  cfg.Temporal.Address,
		Namespace: cfg.Temporal.Namespace,
	})
}
