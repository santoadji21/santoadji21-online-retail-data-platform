package mcp

import (
	"context"
	"encoding/json"
	"slices"

	"github.com/google/jsonschema-go/jsonschema"
	"github.com/modelcontextprotocol/go-sdk/mcp"
)

// toolsListCompat menyederhanakan skema di jawaban tools/list agar bisa dipakai klien yang mengubah skema MCP menjadi
// definisi function untuk model (ChatGPT): pada 2026-12-11 ChatGPT berhasil menyiapkan konektor tetapi gagal
// ("something seems to have gone wrong") sebelum satu pun tools/call sampai ke server. Skema bawaan go-sdk memuat
// subskema boolean (`"data": true` dari field `any`) dan tipe gabungan ["null", X], yang sah menurut JSON Schema tetapi
// sering tidak didukung pengubah skema. Yang diubah HANYA daftar yang dikirim ke klien:
//   - outputSchema dihapus (opsional di MCP; hasil tool tetap membawa teks JSON dan structuredContent),
//   - subskema boolean `true` menjadi `{}`,
//   - tipe ["null", X] menjadi X (argumen yang tidak diisi sudah berarti "tidak ada").
//
// Validasi argumen di server tetap memakai skema asli. Registri tool tidak diubah (daftar disalin).
func toolsListCompat(next mcp.MethodHandler) mcp.MethodHandler {
	return func(ctx context.Context, method string, req mcp.Request) (mcp.Result, error) {
		res, err := next(ctx, method, req)
		if err != nil || method != "tools/list" {
			return res, err
		}
		list, ok := res.(*mcp.ListToolsResult)
		if !ok || list == nil {
			return res, err
		}
		out := *list
		out.Tools = make([]*mcp.Tool, 0, len(list.Tools))
		for _, t := range list.Tools {
			cp := *t
			cp.OutputSchema = nil
			cp.InputSchema = simplifySchema(t.InputSchema)
			out.Tools = append(out.Tools, &cp)
		}
		return &out, nil
	}
}

// simplifySchema menyalin lalu menyederhanakan skema (lihat toolsListCompat). Skema bertipe *jsonschema.Schema
// (bawaan go-sdk) disalin dengan CloneSchemas sehingga urutan properti (PropertyOrder) tetap; bentuk lain disalin
// lewat JSON. Gagal marshal: skema asli dikembalikan apa adanya.
func simplifySchema(schema any) any {
	if s, ok := schema.(*jsonschema.Schema); ok && s != nil {
		cp := s.CloneSchemas()
		simplifyTyped(cp)
		return cp
	}
	b, err := json.Marshal(schema)
	if err != nil {
		return schema
	}
	var v any
	if err := json.Unmarshal(b, &v); err != nil {
		return schema
	}
	return simplifyNode(v)
}

// simplifyTyped: tipe gabungan ["null", X] menjadi X, rekursif ke properties/items/additionalProperties/anyOf/oneOf/allOf.
func simplifyTyped(s *jsonschema.Schema) {
	if s == nil {
		return
	}
	if len(s.Types) > 0 {
		keep := slices.DeleteFunc(slices.Clone(s.Types), func(t string) bool { return t == "null" })
		if len(keep) == 1 {
			s.Type, s.Types = keep[0], nil
		} else {
			s.Types = keep
		}
	}
	for _, p := range s.Properties {
		simplifyTyped(p)
	}
	simplifyTyped(s.Items)
	simplifyTyped(s.AdditionalProperties)
	for _, group := range [][]*jsonschema.Schema{s.AnyOf, s.OneOf, s.AllOf} {
		for _, c := range group {
			simplifyTyped(c)
		}
	}
}

func simplifyNode(v any) any {
	switch x := v.(type) {
	case bool:
		if x {
			return map[string]any{}
		}
		return x
	case map[string]any:
		for k, child := range x {
			switch k {
			case "properties", "$defs", "definitions", "patternProperties":
				if props, ok := child.(map[string]any); ok {
					for name, p := range props {
						props[name] = simplifyNode(p)
					}
				}
			case "items", "additionalProperties", "not":
				x[k] = simplifyNode(child)
			case "anyOf", "oneOf", "allOf", "prefixItems":
				if arr, ok := child.([]any); ok {
					for i := range arr {
						arr[i] = simplifyNode(arr[i])
					}
				}
			case "type":
				if arr, ok := child.([]any); ok {
					var keep []any
					for _, t := range arr {
						if t != "null" {
							keep = append(keep, t)
						}
					}
					if len(keep) == 1 {
						x[k] = keep[0]
					} else if len(keep) > 1 {
						x[k] = keep
					}
				}
			}
		}
		return x
	default:
		return v
	}
}
