// Comando loadtest gera carga constante (aberta, a taxa fixa) contra o
// /decide da política bench-pricing e reporta a distribuição de latência.
//
// A latência é medida a partir do instante em que a requisição deveria ter
// sido enviada, o que evita o viés de "coordinated omission".
package main

import (
	"bytes"
	"flag"
	"fmt"
	"io"
	"math/rand"
	"net/http"
	"os"
	"runtime"
	"sort"
	"sync"
	"time"
)

func main() {
	url := flag.String("url", "http://127.0.0.1:8080/decide", "endpoint /decide")
	rate := flag.Int("rate", 300, "requisições por segundo")
	dur := flag.Duration("duration", 30*time.Second, "duração da medição")
	warm := flag.Duration("warmup", 3*time.Second, "aquecimento (não medido)")
	limit := flag.Duration("p99-limit", 10*time.Millisecond, "limite de p99 para aprovar")
	out := flag.String("report", "", "arquivo markdown para gravar o relatório")
	flag.Parse()

	client := &http.Client{
		Transport: &http.Transport{MaxIdleConnsPerHost: 256, MaxConnsPerHost: 256},
		Timeout:   5 * time.Second,
	}
	rng := rand.New(rand.NewSource(1))
	prazos := []int{12, 24, 36, 48, 60, 18}
	canais := []string{"app", "loja"}
	body := func() []byte {
		return []byte(fmt.Sprintf(`{"score":%.2f,"prazo":%d,"canal":%q,"valor":%d.%02d}`,
			rng.Float64(), prazos[rng.Intn(len(prazos))], canais[rng.Intn(2)], 100+rng.Intn(60000), rng.Intn(100)))
	}

	type sample struct {
		lat time.Duration
		ok  bool
	}
	var (
		mu      sync.Mutex
		samples []sample
		wg      sync.WaitGroup
	)
	total := *warm + *dur
	interval := time.Second / time.Duration(*rate)
	start := time.Now()
	n := int(total / interval)
	for i := 0; i < n; i++ {
		sched := start.Add(time.Duration(i) * interval)
		if d := time.Until(sched); d > 0 {
			time.Sleep(d)
		}
		measured := sched.Sub(start) >= *warm
		b := body()
		wg.Add(1)
		go func() {
			defer wg.Done()
			resp, err := client.Post(*url, "application/json", bytes.NewReader(b))
			ok := err == nil
			if err == nil {
				_, _ = io.Copy(io.Discard, resp.Body)
				resp.Body.Close()
				ok = resp.StatusCode == 200
			}
			lat := time.Since(sched)
			if measured {
				mu.Lock()
				samples = append(samples, sample{lat, ok})
				mu.Unlock()
			}
		}()
	}
	wg.Wait()
	elapsed := time.Since(start) - *warm

	var lats []time.Duration
	errs := 0
	for _, s := range samples {
		if !s.ok {
			errs++
			continue
		}
		lats = append(lats, s.lat)
	}
	if len(lats) == 0 {
		fmt.Fprintln(os.Stderr, "nenhuma requisição bem-sucedida")
		os.Exit(1)
	}
	sort.Slice(lats, func(i, j int) bool { return lats[i] < lats[j] })
	pct := func(p float64) time.Duration {
		i := int(float64(len(lats))*p+0.5) - 1
		if i < 0 {
			i = 0
		}
		if i >= len(lats) {
			i = len(lats) - 1
		}
		return lats[i]
	}
	p99 := pct(0.99)
	verdict := "APROVADO"
	if p99 >= *limit || errs > 0 {
		verdict = "REPROVADO"
	}
	report := fmt.Sprintf(`# Relatório de carga

- Alvo: %s
- Política: bench-pricing (9 nós, decision table de 50 linhas)
- Carga: %d req/s constantes por %s (após %s de aquecimento), taxa aberta
- Máquina: %s/%s, %d CPUs, %s
- Data: %s

| Métrica | Valor |
|---|---|
| Requisições medidas | %d |
| Taxa efetiva | %.1f req/s |
| Erros (status != 200) | %d |
| p50 | %s |
| p90 | %s |
| p99 | %s |
| p99.9 | %s |
| máx | %s |

**Limite:** p99 < %s → **%s**
`, *url, *rate, *dur, *warm, runtime.GOOS, runtime.GOARCH, runtime.NumCPU(), runtime.Version(),
		time.Now().Format("2006-01-02 15:04:05 MST"), len(samples),
		float64(len(samples))/elapsed.Seconds(), errs,
		pct(0.50), pct(0.90), p99, pct(0.999), lats[len(lats)-1], *limit, verdict)
	fmt.Print(report)
	if *out != "" {
		if err := os.WriteFile(*out, []byte(report), 0o644); err != nil {
			fmt.Fprintln(os.Stderr, err)
			os.Exit(1)
		}
	}
	if verdict != "APROVADO" {
		os.Exit(1)
	}
}
