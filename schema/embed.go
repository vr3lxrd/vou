// Package schema embute os JSON Schemas do vou.
package schema

import _ "embed"

//go:embed policy.v1.json
var PolicyV1 []byte

//go:embed tests.v1.json
var TestsV1 []byte
