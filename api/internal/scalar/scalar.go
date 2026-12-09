// Package scalar berisi scalar kustom GraphQL: Date (YYYY-MM-DD) dan Decimal (string desimal).
package scalar

import (
	"fmt"
	"io"
	"regexp"
	"strconv"
	"time"

	"github.com/99designs/gqlgen/graphql"
	"github.com/vektah/gqlparser/v2/gqlerror"
)

const dateLayout = "2006-01-02"

func badInput(format string, a ...any) error {
	return &gqlerror.Error{
		Message:    fmt.Sprintf(format, a...),
		Extensions: map[string]any{"code": "BAD_USER_INPUT"},
	}
}

func MarshalDate(t time.Time) graphql.Marshaler {
	return graphql.WriterFunc(func(w io.Writer) {
		_, _ = io.WriteString(w, strconv.Quote(t.Format(dateLayout)))
	})
}

// UnmarshalDate menerima hanya string ISO YYYY-MM-DD yang valid (time.Parse menolak 2011-13-40).
func UnmarshalDate(v any) (time.Time, error) {
	s, ok := v.(string)
	if !ok {
		return time.Time{}, badInput("tanggal harus berupa string YYYY-MM-DD")
	}
	t, err := time.Parse(dateLayout, s)
	if err != nil {
		return time.Time{}, badInput("tanggal tidak valid, gunakan format YYYY-MM-DD")
	}
	return t, nil
}

var decimalRe = regexp.MustCompile(`^-?\d{1,20}(\.\d{1,6})?$`)

func MarshalDecimal(s string) graphql.Marshaler {
	return graphql.WriterFunc(func(w io.Writer) {
		_, _ = io.WriteString(w, strconv.Quote(s))
	})
}

func UnmarshalDecimal(v any) (string, error) {
	s, ok := v.(string)
	if !ok || !decimalRe.MatchString(s) {
		return "", badInput("desimal tidak valid, kirim sebagai string seperti \"123.45\"")
	}
	return s, nil
}
