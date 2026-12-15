package runtime

import (
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"os"
	"sort"
)

// PolicyID identifica a política que produziu a resposta.
type PolicyID struct {
	Product string `json:"product"`
	Version string `json:"version"`
	Digest  string `json:"digest"`
}

// ErrorBody é o corpo de erro das respostas 400 e 422.
type ErrorBody struct {
	Code       string      `json:"code"`
	Node       string      `json:"node,omitempty"`
	Message    string      `json:"message,omitempty"`
	Unresolved []string    `json:"unresolved,omitempty"`
	Violations []Violation `json:"violations,omitempty"`
}

// Response é o corpo de resposta de /decide. O mesmo tipo é produzido pelo
// serviço compilado, pelo harness e pelo interpretador do IR.
type Response struct {
	Output map[string]any `json:"output,omitempty"`
	Trace  Trace          `json:"trace,omitempty"`
	Error  *ErrorBody     `json:"error,omitempty"`
	Policy *PolicyID      `json:"policy,omitempty"`
}

// Engine executa a decisão sobre inputs já validados e tipados e devolve os
// outputs finais prontos para JSON.
type Engine func(in map[string]any) (map[string]any, Trace, error)

// Service reúne a identificação, os contratos e o motor de uma política.
type Service struct {
	PolicyID
	Inputs  []FieldSpec
	Outputs []FieldSpec
	Engine  Engine
}

// Process valida o input, executa o flow e devolve o status HTTP e a resposta.
func (s *Service) Process(raw map[string]any) (int, Response) {
	id := s.PolicyID
	vals, vs := Coerce(s.Inputs, raw)
	if len(vs) > 0 {
		return http.StatusBadRequest, Response{
			Error: &ErrorBody{Code: CodeInvalid, Message: "input inválido", Violations: vs},
		}
	}
	out, tr, err := s.Engine(vals)
	if err != nil {
		var de *DecisionError
		if !errors.As(err, &de) {
			de = &DecisionError{Code: CodeEvalError, Message: err.Error()}
		}
		return http.StatusUnprocessableEntity, Response{
			Trace: tr, Policy: &id,
			Error: &ErrorBody{Code: de.Code, Node: de.Node, Message: de.Message, Unresolved: de.Unresolved},
		}
	}
	return http.StatusOK, Response{Output: out, Trace: tr, Policy: &id}
}

// Handler devolve o mux HTTP do serviço.
func (s *Service) Handler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("/decide", s.handleDecide)
	mux.HandleFunc("/healthz", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
	})
	mux.HandleFunc("/policy", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, map[string]any{
			"product": s.Product, "version": s.Version, "digest": s.Digest,
			"inputs": s.Inputs, "outputs": s.Outputs,
		})
	})
	return mux
}

func (s *Service) handleDecide(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		w.Header().Set("Allow", http.MethodPost)
		writeJSON(w, http.StatusMethodNotAllowed, Response{Error: &ErrorBody{Code: "method_not_allowed", Message: "use POST"}})
		return
	}
	body, err := io.ReadAll(io.LimitReader(r.Body, 1<<20))
	if err != nil {
		writeJSON(w, http.StatusBadRequest, Response{Error: &ErrorBody{Code: CodeInvalid, Message: "falha ao ler o corpo"}})
		return
	}
	raw, err := DecodeObject(body)
	if err != nil {
		writeJSON(w, http.StatusBadRequest, Response{Error: &ErrorBody{Code: CodeInvalid, Message: err.Error()}})
		return
	}
	status, resp := s.Process(raw)
	writeJSON(w, status, resp)
}

// DecodeObject lê um objeto JSON preservando números como json.Number.
func DecodeObject(b []byte) (map[string]any, error) {
	dec := json.NewDecoder(bytes.NewReader(b))
	dec.UseNumber()
	var v any
	if err := dec.Decode(&v); err != nil {
		return nil, errors.New("corpo não é JSON válido: " + err.Error())
	}
	if dec.More() {
		return nil, errors.New("corpo contém conteúdo após o objeto JSON")
	}
	m, ok := v.(map[string]any)
	if !ok {
		return nil, errors.New("corpo deve ser um objeto JSON")
	}
	return m, nil
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

// Serve escuta em PORT (padrão 8080).
func Serve(s *Service) error {
	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}
	srv := &http.Server{Addr: ":" + port, Handler: s.Handler()}
	return srv.ListenAndServe()
}

// HarnessCase / HarnessResult formam o protocolo do binário harness.
type HarnessCase struct {
	Name  string         `json:"name"`
	Input map[string]any `json:"input"`
}

type HarnessResult struct {
	Name   string   `json:"name"`
	Status int      `json:"status"`
	Body   Response `json:"body"`
}

// RunHarness lê casos (JSON) de r e escreve os resultados em w, chamando o
// motor diretamente, sem HTTP.
func RunHarness(s *Service, r io.Reader, w io.Writer) error {
	data, err := io.ReadAll(r)
	if err != nil {
		return err
	}
	dec := json.NewDecoder(bytes.NewReader(data))
	dec.UseNumber()
	var cases []HarnessCase
	if err := dec.Decode(&cases); err != nil {
		return err
	}
	results := make([]HarnessResult, 0, len(cases))
	for _, c := range cases {
		st, resp := s.Process(c.Input)
		results = append(results, HarnessResult{Name: c.Name, Status: st, Body: resp})
	}
	return json.NewEncoder(w).Encode(results)
}

// SortedKeys devolve as chaves de um mapa em ordem estável.
func SortedKeys[V any](m map[string]V) []string {
	keys := make([]string, 0, len(m))
	for k := range m {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	return keys
}
