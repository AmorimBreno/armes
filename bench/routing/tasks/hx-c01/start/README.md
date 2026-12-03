# gateway-client

Cliente HTTP interno do gateway. Configuração em camadas (veja `src/config/`).

Ordem de precedência (menor para maior), conforme o design original:
`defaults` < `perfil regional` < `ambiente (NODE_ENV)` < variáveis `APP_*`.

Variáveis de ambiente suportadas: ver `src/config/envvars.mjs`.
