package mcp

import (
	"errors"
	"reflect"
	"strconv"
	"testing"
)

func TestFilterGQL(t *testing.T) {
	if got := (FilterArgs{}).gql(); len(got) != 0 {
		t.Fatalf("kosong harus map kosong, dapat %v", got)
	}
	got := FilterArgs{From: "2011-01-01", Countries: []string{"Germany"}}.gql()
	want := map[string]any{"from": "2011-01-01", "countries": []string{"Germany"}}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("gql = %v", got)
	}
}

func TestFilterValidate(t *testing.T) {
	var many []string
	for i := 0; i < 51; i++ {
		many = append(many, "N"+strconv.Itoa(i))
	}
	for name, f := range map[string]FilterArgs{
		"51 negara":    {Countries: many},
		"from salah":   {From: "01/02/2011"},
		"to bukan tgl": {To: "2011-13-40"},
	} {
		var te *ToolError
		if err := f.validate(); !errors.As(err, &te) {
			t.Errorf("%s: harus *ToolError, dapat %v", name, err)
		}
	}
	for name, f := range map[string]FilterArgs{
		"kosong":     {},
		"50 negara":  {Countries: many[:50]},
		"from>to ok": {From: "2011-12-01", To: "2011-01-01"},
	} {
		if err := f.validate(); err != nil {
			t.Errorf("%s: tidak boleh galat: %v", name, err)
		}
	}
}
