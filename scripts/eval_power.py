"""Poder estatistico para A/B de skills e prompts com poucas tarefas (Armes).
Modelo: cada tarefa i tem probabilidade latente p_i ~ Beta(mu*kappa, (1-mu)*kappa);
o tratamento soma delta ao logit de p_i. Cada tarefa roda k vezes por braco;
nota da tarefa = media das k repeticoes. Teste: inversao de sinais pareada
(sign-flip) sobre a diferenca por tarefa, bicaudal, alfa 0,05.
Uso: python3 eval_power.py   (semente fixa, reproduzivel)
"""
import numpy as np
rng = np.random.default_rng(7)
def logit(p): return np.log(p/(1-p))
def expit(x): return 1/(1+np.exp(-x))
def signflip_p(d, flips=999):
    obs = abs(d.mean())
    if obs == 0: return 1.0
    s = rng.choice([-1, 1], size=(flips, d.size))
    return (1 + (np.abs((s*d).mean(axis=1)) >= obs - 1e-12).sum())/(flips+1)
def power(T, k, mu, delta, kappa=4.0, sims=600):
    hit = 0
    for _ in range(sims):
        p = rng.beta(mu*kappa, (1-mu)*kappa, size=T).clip(1e-3, 1-1e-3)
        pb = expit(logit(p)+delta)
        a = rng.binomial(k, p)/k
        b = rng.binomial(k, pb)/k
        d = b-a
        if signflip_p(d) < 0.05 and d.mean() > 0: hit += 1
    return hit/sims
if __name__ == "__main__":
    # delta de logit que leva mu=0,5 a ~0,60 e ~0,70 (media marginal calculada abaixo)
    for mu, label in [(0.5, "base 50%")]:
        for delta in (0.4, 0.85):
            p = rng.beta(mu*4, (1-mu)*4, size=200000)
            gain = (expit(logit(p.clip(1e-3,1-1e-3))+delta)-p).mean()
            print(f"{label}, delta logit {delta}: ganho medio {gain*100:.1f} pontos percentuais")
            print("tarefas\\k   k=1    k=3    k=5")
            for T in (10, 20, 30, 50, 100):
                print(f"{T:>7}   " + "  ".join(f"{power(T,k,mu,delta):5.2f}" for k in (1,3,5)))
