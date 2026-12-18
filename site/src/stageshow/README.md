# Kit do stageshow (cópia fixa)

`kit/` é uma cópia do kit React da skill **stageshow** (MIT, © 2026 Benji Taylor; ver `LICENSE` e `NOTICE.md`), tirada de `editor/.agents/skills/stageshow/kit/` em 2026-12-18.

A cópia é intencional: o site precisa de estabilidade e a pasta da skill não é versionada com as dependências. Para atualizar:

```sh
rm -rf site/src/stageshow/kit
cp -R editor/.agents/skills/stageshow/kit site/src/stageshow/kit
cd site && npm run build   # e confira as cenas em npm run dev
```

As cenas do site ficam em `site/src/scenes/` e importam `../../stageshow/kit`. A cópia de trabalho de cada cena (onde ela é filmada e verificada com `film.mjs --gate`) fica em `editor/.agents/skills/stageshow/examples/vou-*`.
