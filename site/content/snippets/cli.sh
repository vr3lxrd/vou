go build -o vou ./cmd/vou

vou check examples/credito-pessoal/policy.json           # valida e analisa
vou test  examples/credito-pessoal/policy.json           # compila e roda os testes no binário gerado
vou build examples/credito-pessoal/policy.json -o out/   # só publica se tudo passar
vou image examples/credito-pessoal/policy.json           # + imagem vou-credito-pessoal:2026.10.1
