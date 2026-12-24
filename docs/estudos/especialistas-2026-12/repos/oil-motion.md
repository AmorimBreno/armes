# oil-oil/oil-motion

Commit `e89f2344c6f532d3da2c71e66ddf84c801cc1662`. Cópia parcial em `C:/Users/breno/AppData/Local/Temp/claude/s/375292949410/scratchpad/repos/oil-motion` (pasta temporária). Nada foi executado.

## Licença

MIT, "Copyright (c) 2026 Lin Zhihuang" (`LICENSE`). Não há NOTICE nem licença separada. Quem redistribui precisa manter o aviso de copyright e o texto da licença em todas as cópias ou partes substanciais. Sem garantia. Ao copiar para o app, levar o `LICENSE` junto.

## A skill (uma só)

`SKILL.md` na raiz, em chinês, 157 linhas, mais 12 referências, scripts Python, um componente Node para guardar a chave e três módulos TypeScript.

**O que ensina.** Fazer animação web a partir de vídeo ou sequência de quadros gerados por IA, controlada por rolagem, ponteiro, arrasto, toque, áudio ou estado. Vai do contrato de intenção aos quadros-chave, piloto, verificação, atlas ou vídeo e player na página.

**Alcance.** A própria descrição (`SKILL.md:3`) exclui transições e microinterações que CSS, JS, SVG ou Lottie resolvem. **Ela não cobre o movimento de interface, que é o centro do especialista `animacao`.** Serve como capacidade avançada dele; o dia a dia precisa de outra skill ou guia.

**Manda executar.** `pip install -r scripts/requirements.txt` (`SKILL.md:14`); `npm ci --ignore-scripts` e `profile.ts status|setup|run` (`references/api-key-setup.md:10-12`); `image_job.py`, `video_job.py` (pagos); `motion_budget.py`, `production_gate.py`, `compile_scroll_video.py`, `motion_pipeline.py`, `optimize_motion.py`, `loop_cleanup.py`, `composite_alpha_keyframe.py`, `compose_travel_frames.py`, `create_explainer.py`.

**Depende de.** Python 3.10+ (Pillow, numpy, PyYAML, keyring), ffmpeg e ffprobe, Node 22.18+ com `@napi-rs/keyring`, e ZenMux (pago, chave de API; modelos `gpt-image-2.5-flare` e `minimax-h3-max`). Não usa subagentes, hooks, MCP nem comandos do Claude Code. `agents/openai.yaml` é metadado do Codex.

**Cabe no app?** Sim para o processamento local, com leitura, gravação e bash. As verificações pedem olhar folhas de contato (leitura de imagem) e a página real (captura de tela). A geração de vídeo consulta por até 20 min, e o servidor da chave fica 30 min no ar: ambos precisam de processo em segundo plano. O usuário precisa poder abrir o link local. O autor só validou o cofre de credenciais no macOS; no Windows falta teste.

## O que entra e o que fica fora

Entra: `SKILL.md`, `references/`, `scripts/` (com `credential-ui`, sem os testes), `assets/*.ts`, `assets/*.json`, `assets/motion-explainer-template.html`, `LICENSE`. Cerca de 11 mil linhas e 443 KB. A raiz é a única fonte, sem duplicata por editor.

Fora: `tests/`, `scripts/credential-ui/tests/`, `evals/`, `.github/`, `assets/demo/` (MP4 de 1 MB), `assets/readme/`, READMEs da raiz e `agents/openai.yaml`.

## Segurança

Não achei telemetria, instrução para ignorar regras ou esconder algo do usuário, nem download seguido de execução.

- **Envio de dados:** prompts, imagens de referência e quadros vão para `https://zenmux.ai/api/v1` e os modelos por trás (`image_job.py:29`, `video_job.py:33`; o `README.md:173` avisa). Referências do usuário podem ser privadas.
- **Download:** baixa imagem e vídeo da URL que a API devolver, sem checar o domínio (`image_job.py:156`, `video_job.py:99`, `:373-390`). Não executa o conteúdo.
- **A chave pode vazar para o agente:** `credential-ui/src/profile.ts:69` injeta `ZENMUX_API_KEY` em qualquer comando passado após `run default --`. Um `... -- env` imprimiria a chave. A proteção é só convenção. O app deve limitar o programa executado.
- **Pedido de chave:** o fluxo manda o usuário preencher numa página local (127.0.0.1, token aleatório, CSP) e proíbe colar no chat. Bem feito.
- **Fora do projeto:** grava no cofre do sistema; lê `~/.config/oil-motion/config.json`, onde pode haver chave antiga em texto (`oil_motion_config.py:27`, `:54`).
- **Apagamento:** `--force` apaga o conteúdo da pasta de saída com `rmtree` (`motion_pipeline.py:84`, `loop_cleanup.py:61-63`, `optimize_motion.py:57-59`, `compile_scroll_video.py:607-612`). Só o último recusa raiz e home. Um caminho errado apaga o projeto.
- **Trava fraca:** a documentação diz que `--stage` é obrigatório, mas o código assume `pilot` (`video_job.py:452`), que dispensa aprovação. A aprovação do piloto é gravada pelo próprio agente. O gasto precisa de confirmação no app.
- **Instalação:** `pip install` sem versões travadas, no Python do sistema.

## Cinco ideias de método

1. **Contrato antes de gerar.** Registrar sujeito, estilo nas palavras do usuário, o que dispara o movimento e o que precisa continuar igual. Depois conferir a entrega contra esse registro, item a item.
2. **Três perguntas separadas:** de quem é o fundo, qual o formato de mídia e como o tempo é controlado. Uma resposta não se deduz da outra; rolagem não implica arrastar o tempo quadro a quadro.
3. **Piloto na página real antes de produzir em lote**, com portas em ordem (intenção, quadros, vídeo, compilação, tempo, execução). Falha se corrige na origem, sem remendo no player.
4. **Uma fonte da verdade para o tempo.** O manifesto é gerado do vídeo final, e o estado de parada é o último quadro visível, não a fronteira do trecho.
5. **Separar movimento de sentido e de geometria.** Posição, escala e rotação são código; só mudança de forma, material ou oclusão justifica gerar vídeo. E toda animação tem um único trabalho declarado, com alternativa estática para quem reduz movimento.
