package temporal

import (
	"fmt"
	"time"
)

func NewWorkflowID(prefix string) string {
	return fmt.Sprintf("%s-%d", prefix, time.Now().UnixNano())
}
