Tenho um mini motor reativo (tipo planilha) em `reactive/`, e o teste `tests/test_engine.py::test_notification_order_same_level` falha na CI mais ou menos 1 vez a cada 2 execuções, mas "na minha máquina" passa quase sempre. Fora isso, em produção a gente já viu duas coisas estranhas que não consegui reproduzir de forma confiável: (1) um observador que tinha acabado de ser removido por outro observador ainda sendo chamado, e (2) logs com notificações de dois lotes de atualização intercalados quando um observador chama `set_many` de dentro do callback.

O comportamento esperado está descrito no `README.md` da pasta. Quero que o motor siga exatamente aquilo, de forma determinística (rodando com qualquer `PYTHONHASHSEED`), sem mudar a API pública (`Engine.source/computed/set_many/get/subscribe/unsubscribe`).

Não mexa nos testes existentes além de acrescentar os seus. Python 3.13, só stdlib.
