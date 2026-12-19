import type { CascadeDef, Papel, PermissionMode, Tier, ToolName } from "../types.js";

/**
 * Tipos do motor de grafo (T9). Um workflow é um grafo de nós fechados
 * (`task, route, parallel, join, loop, approval, subflow, end`) com estado tipado por chaves.
 * Esquema YAML e regras do validador: docs/GRAFO.md.
 */

export type StateType = "text" | "number" | "boolean" | "json";

export interface StateKeyDef {
  type: StateType;
  /** nome legível (usado no resumo do Commander) */
  label?: string;
}

/** Condição determinística sobre o estado (rotas e saída de loops). Sem `eval`. */
export type Cond =
  | { all: Cond[] }
  | { any: Cond[] }
  | { not: Cond }
  | {
      /** caminho no estado: `chave`, `chave.campo` (json) ou embutido: `$loop.<id>`, `$revisoes.<id>`, `$falhas.<join>` */
      key: string;
      eq?: unknown;
      ne?: unknown;
      gt?: number;
      gte?: number;
      lt?: number;
      lte?: number;
      contains?: string;
      matches?: string;
      exists?: boolean;
      empty?: boolean;
    };

/** Cascata no nó task: igual ao passo antigo, com especificação opcional para o juiz. */
export interface TaskCascade extends CascadeDef {
  /** modelo de texto da especificação que o juiz recebe; padrão: tarefa + "Plano aprovado:" + estado `plan` */
  spec?: string;
}

interface NodeBase {
  id: string;
  /** rótulo para a UI */
  label?: string;
}

export interface TaskNode extends NodeBase {
  type: "task";
  agent: string;
  tier: Tier;
  /** papel do agente para as métricas de 4.6 (padrão: executor) */
  papel?: Papel;
  system: string;
  prompt: string;
  /** chave do estado que recebe a saída (padrão: o id do nó) */
  writes?: string;
  cascade?: TaskCascade;
  /**
   * Agente com ferramentas (L1): `true` (read_file, write_file, edit_file, list_dir, bash), `read` (só leitura)
   * ou uma lista. Roda o loop de src/agent na pasta do projeto, com as permissões do modo atual.
   */
  tools?: true | "all" | "read" | ToolName[];
  /** limite de turnos do loop com ferramentas (padrão: AGENT_PROFILE_V17.defaultMaxTurns = 30) */
  maxTurns?: number;
  /** fixa o modo de permissão deste nó (ex.: `plan` = só leitura), ignorando o modo da sessão */
  mode?: PermissionMode;
  /** caminhos do projeto onde este nó pode gravar (write_file e edit_file); ver `PermissionPolicy.writePaths` */
  writePaths?: string[];
  /** conferência automática: ao encerrar, o Armes roda `command` na pasta do projeto; se falhar, devolve a saída ao agente (até `maxAttempts`, padrão 3) */
  check?: { command: string; maxAttempts?: number };
  /** parâmetros do laço vindos de uma técnica `perfil-agente` (docs/TECNICAS.md); ausentes = AGENT_PROFILE_V17 */
  perfil?: { truncateChars?: number; verifyBeforeStop?: number; defaultMaxTurns?: number; verifyResult?: boolean; stablePrefix?: boolean; richTools?: boolean; parity?: boolean };
  /** descrições das ferramentas vindas de uma técnica `tool-perfil` (substituem as do perfil) */
  descricoes?: Partial<Record<ToolName, string>>;
  next?: string | null;
}

export interface RouteNode extends NodeBase {
  type: "route";
  cases: { when: Cond | string; to: string }[];
  /** obrigatório: para onde ir quando nenhum caso vale */
  else: string;
}

export interface BranchDef {
  name: string;
  start: string;
  /** orçamento próprio do ramo (além das regras globais) */
  budget?: { usd?: number; iterations?: number };
}

export interface ParallelNode extends NodeBase {
  type: "parallel";
  branches: BranchDef[];
  /** id do nó join que fecha os ramos */
  join: string;
  /** fail-fast (padrão): um ramo falhou, os outros param e o nó falha; continue: os outros seguem */
  onFailure?: "fail-fast" | "continue";
}

export interface JoinNode extends NodeBase {
  type: "join";
  /** all: junta todos os ramos que terminaram; best: um juiz escolhe o melhor ramo */
  policy: "all" | "best";
  /** chave que recebe o resultado da junção */
  writes?: string;
  /** agente da junção (papel "junção"): integra (all) ou escolhe (best, obrigatório) */
  agent?: string;
  tier?: Tier;
  system?: string;
  prompt?: string;
  next?: string | null;
}

export interface LoopNode extends NodeBase {
  type: "loop";
  /** primeiro nó do corpo; o último nó do corpo volta para o loop */
  body: string;
  /** limite de iterações (obrigatório) */
  max: number;
  /** condição de saída, avaliada a cada chegada ao nó (antes de cada iteração) */
  until?: Cond | string;
  next?: string | null;
}

export interface ApprovalNode extends NodeBase {
  type: "approval";
  message: string;
  /** chave do estado mostrada ao humano */
  show?: string;
  /** nó anterior para onde voltar quando o humano pede ajustes */
  revise?: string;
  /** limite de pedidos de ajuste neste nó (padrão 5) */
  maxRevisions?: number;
  /** mensagens do Commander (padrões: as do workflow de 2 fases) */
  approvedMessage?: string;
  /** DESC-09: hash sha-256 do conteúdo aprovado para impedir aprovação sobre versão alterada */
  hashPlano?: string;
  next?: string | null;
}

export interface SubflowNode extends NodeBase {
  type: "subflow";
  /** nome em `flows:` (o carregador também aceita caminho de arquivo .yaml e o embute em `flows`) */
  flow: string;
  /** chave do subfluxo ← chave do pai */
  inputs?: Record<string, string>;
  /** chave do pai ← chave do subfluxo */
  outputs?: Record<string, string>;
  next?: string | null;
}

export interface EndNode extends NodeBase {
  type: "end";
}

export type NodeDef = TaskNode | RouteNode | ParallelNode | JoinNode | LoopNode | ApprovalNode | SubflowNode | EndNode;
export type NodeType = NodeDef["type"];

export interface GraphDef {
  name: string;
  description?: string;
  /** chaves do estado e seus tipos */
  state: Record<string, StateKeyDef>;
  /** primeiro nó (padrão: o primeiro da lista) */
  start: string;
  nodes: NodeDef[];
  /** subfluxos embutidos, por nome */
  flows?: Record<string, GraphDef>;
}

export const NODE_TYPES: NodeType[] = ["task", "route", "parallel", "join", "loop", "approval", "subflow", "end"];

/** Achado do validador: `code` estável para testes, `message` em português. */
export interface GraphIssue {
  code:
    | "esquema"
    | "id-duplicado"
    | "ref-inexistente"
    | "rota-sem-else"
    | "ciclo-sem-limite"
    | "loop-sem-limite"
    | "loop-sem-retorno"
    | "join-incompleto"
    | "join-sem-parallel"
    | "chave-dupla"
    | "chave-nao-declarada"
    | "leitura-isolada"
    | "inalcancavel"
    | "revise-adiante"
    | "escopo"
    | "aprovacao-em-ramo"
    | "best-sem-agente"
    | "subflow-recursivo"
    | "fim-em-escopo";
  node?: string;
  message: string;
}
