# Auditoria Geral e Completa de Engenharia de Software e Segurança — Gelato Manager V2

**Data da Auditoria:** 03 de Dezembro de 2026  
**Escopo Auditado:** Varredura integral, linha por linha e arquivo por arquivo, de todo o código-fonte, configurações, scripts SQL, suíte de testes e ambiente do projeto `f:\sorveteria`, além de inspeção direta (somente leitura) do banco PostgreSQL 17.6 em produção no Supabase (`odcqfmkmfasptnqzypcl`), verificação de tipagem (`npx tsc --noEmit --strict`), auditoria de dependências (`npm audit`) e scanner de segurança (`security_scan.py`).

---

## 1. Sumário Executivo

### Veredito Técnico Objetivo
> **STATUS: NÃO APTO PARA PRODUÇÃO SEM CORREÇÕES P0**

Embora auditorias anteriores (`AUDITORIA_FINAL_CONSOLIDADA_V2.md`, `AUDITORIA_SPRINT_9_FINAL.md`) tenham declarado o sistema "100% homologado", "com banco blindado por RLS" e "0 erros de TypeScript", a auditoria direta do código atual e do banco de dados em produção revelou **falhas críticas ativas de segurança, integridade financeira, corrupção de estoque, divergências graves de schema e funcionalidades inoperantes**:

1. **Autenticação e Autorização Comprometidas (Client-Side Only + Backdoor):**
   - `AuthContext.tsx` possui backdoor literal (`password === 'admin123'` ou `password === empData.pin_code`), persiste `pin_code` em texto puro no `localStorage`, e hidrata privilégios diretamente de JSON editável no navegador.
   - `Login.tsx` expõe na UI os PINs de `Caixa` (`1234`), `Produção` (`5678`) e `Administrador` (`9999`) sem guarda de ambiente.
   - `Employees.tsx` permite que `Gerente` crie/edite/promova usuários para `Administrador` (escalação vertical de privilégio) e exibe o `pin_code` de todos os colaboradores em texto puro.
2. **Banco de Dados Aberto ao Público (`anon`):**
   - Em `pg_policies` do banco vivo, **todas** as tabelas operacionais e sensíveis (`employees`, `orders`, `order_payments`, `cash_register_sessions`, `audit_logs`, `settings`, `production_batches`, etc.) possuem políticas `USING (true)` / `WITH CHECK (true)` para `{public}`.
   - As 4 RPCs `SECURITY DEFINER` (`finalize_sale`, `cancel_sale`, `complete_production_batch`, `reconcile_tub`) são executáveis livremente pela role `anon`, e `complete_production_batch` possui `search_path` mutável (alerta `0011` do Supabase).
3. **Corrupção Ativa de Estoque e Custos (200% a 2000x):**
   - A RPC `complete_production_batch` faz `UPDATE ingredients` manual **e** `INSERT INTO inventory_movements ('OUT')`, disparando o trigger ativo `update_stock_on_movement` — causando **baixa dupla (200%) de estoque**, sem conversão de unidades (`500 g` em receita vira `-500 kg` × 2 = `-1000 kg` e custo 1000x inflado!), sem lock `FOR UPDATE` e permitindo concluir lotes `CANCELLED`.
   - O mesmo conflito com o trigger ocorre em `inventoryService.recordMovement`, que também envia `'LOSS'` e `'ADJUST'` (violando o `CHECK` vivo `'IN' | 'OUT' | 'ADJUSTMENT'`).
4. **Módulo de Caixa e Vendas Quebrados/Vulneráveis:**
   - `cashRegisterService.ts` grava `status = 'open'/'closed'` e `movement_type = 'sangria'/'suprimento'`, violando as constraints vivas `'OPEN'/'CLOSED'` e `'SUPPLY'/'BLEED'`; compara `payment_method === 'money'/'pix'` enquanto o banco grava `'DINHEIRO'/'PIX'` (zerando dinheiro e PIX no resumo); não desconta troco (`change_amount`) e contabiliza pedidos cancelados.
   - `NewOrder.tsx` permite finalizar vendas com o caixa fechado; `finalize_sale` aceita `payments: []` (venda gratuita marcada como `'Delivered'`), desconto negativo/ilimitado e `tare_weight` arbitrário; `CheckoutModal.tsx` corrompe `change_amount` ao remover split payments e não tem trava síncrona contra duplo clique.
   - Precificação por bola diverge entre `ScoopSelectionModal.tsx`, `usePOS.ts` (que ao incrementar quantidade `+` descarta `scoopCount`) e `finalize_sale`.
5. **Cubas e Balança Serial Inoperantes:**
   - `reconcile_tub` (RPC viva) e `tubService.ts` gravam `'empty'`/`'in_use'` em minúscula, violando `tubs_status_check` (`'IN_USE'`, `'EMPTY'`, etc.); `Inventory.tsx` omite `employeeId`/`terminalId` enviando UUID nulo `00000000-...`; `productionService.completeBatchWithTubs` envia `'COLD_STORAGE'` fora de transação e engole o erro.
   - `WeightSelectionModal.tsx` nunca se re-inscreve no `WebSerialScaleAdapter` ao conectar a balança serial (`useEffect` depende apenas de `[isOpen]`), travando a pesagem em `0,000 kg`.
6. **Vulnerabilidades de Injeção e Dependências:**
   - **Stored/Reflected XSS** em `ReceiptPrinterAdapter.ts` (`iframe` same-origin via `document.write` sem sanitização, permitindo roubo do `localStorage` com `pin_code`).
   - **PostgREST Filter Injection** em `customerService.ts` (`.or()` interpolado).
   - **CSV Formula Injection (CWE-1236)** em `Reports.tsx`.
   - **16 vulnerabilidades no `npm audit`** (1 crítica em `cross-spawn`, 11 altas incluindo `react-router-dom` / `react-router`, `vite`, `rollup`, `ws`, `js-yaml`, `minimatch`, `flatted`, `brace-expansion`).

### Métricas Consolidadas de Inspeção

| Verificação Executada | Resultado Observado |
|---|---|
| **Arquivos Auditados** | **100% do código-fonte, configs, SQL e testes** (além de inventário completo de `.env*` e `public/BASE BRANCA 3.xlsm`) |
| **`npx tsc --noEmit` (config atual)** | Exit code `0` (mas `strict: false`, sem `@types/react`, mascarando `any` e nulabilidades) |
| **`npx tsc --noEmit --strict`** | **Centenas de erros TS7016/TS7026/TS7031** (ausência de `@types/react`, `@types/react-dom` e erros de tipagem) |
| **`npm audit`** | **16 vulnerabilidades** (1 Crítica, 11 Altas, 3 Moderadas, 1 Baixa); `npm audit --omit=dev`: **10** (1 Crítica, 7 Altas, 2 Moderadas) |
| **`security_scan.py`** | Status `[!!] CRITICAL ISSUES FOUND` — ausência de headers de segurança (CSP/HSTS/X-Frame-Options) e falso-positivos no próprio script `.agent` |
| **Supabase Advisors (Segurança)** | 1 `function_search_path_mutable` (`complete_production_batch`), 4 `anon_security_definer_function_executable`, 4 `authenticated_security_definer_function_executable` |
| **Supabase Advisors (Performance)** | 27 FKs sem índice, 50 políticas RLS permissivas múltiplas, 1 `auth_rls_initplan` (`ingredient_technical_profiles`), 22 índices não utilizados |

### Distribuição Consolidada de Achados por Severidade

| Camada Auditada | Crítico | Alto | Médio | Baixo | Total |
|---|---:|---:|---:|---:|---:|
| Infraestrutura, Config, Core & AuthContext | 4 | 6 | 9 | 7 | **26** |
| Banco de Dados (SQLs + Live PostgreSQL 17) | 6 | 5 | 4 | 2 | **17** |
| Serviços Core, PDV, Impressora & Balanças (13 arq.) | 10 | 21 | 19 | 12 | **62** |
| Serviços Produção, Formulação & Estoque (6 arq.) | 12 | 12 | 12 | 4 | **40** |
| Hooks React (4 arq.) | 3 | 8 | 7 | 0 | **18** |
| Componentes UI/Modais (14 arq.) | 9 | 21 | 19 | 13 | **62** |
| Páginas Operacionais & Relatórios (13 arq.) | 11 | 28 | 21 | 8 | **68** |
| Suíte de Testes & Gates de Deploy (4 arq.) | 7 | 4 | 2 | 0 | **13** |
| **TOTAL GERAL** | **62** | **105** | **93** | **46** | **306** |

---

### Contraste: Auditorias Anteriores vs. Realidade Comprovada

| Afirmação em `AUDITORIA_FINAL_CONSOLIDADA_V2.md` / `AUDITORIA_SPRINT_9_FINAL.md` | Realidade Comprovada no Código e Banco Vivo |
|---|---|
| *"Banco Supabase blindado com RLS em 100% das tabelas e escritas restritas a usuários autorizados"* | RLS está habilitado, porém **quase todas as policies são `FOR ALL USING (true) WITH CHECK (true)` para `{public}`**; `ingredient_technical_profiles` libera explicitamente `auth.role() = 'anon'`; `tubs` tem apenas `SELECT` (sem `INSERT`/`UPDATE`). |
| *"RPC `finalize_sale` anti-tampering com baixa automática de estoque"* | Se `payments` vier vazio `[]` ou omitido, **pula a validação `v_total_paid < v_calculated_total`** e grava venda `'Delivered'` paga com R$ 0,00. Aceita `discount < 0` e `tare_weight` do cliente. Não baixa embalagens/insumos; só tenta abater cubas em sabores `is_premium = true` usando `status IN ('in_use', 'active')` (minúsculas), que nunca casa com `'IN_USE'`. |
| *"RPC `reconcile_tub` homologada"* | Na função viva no Postgres, atualiza `status = 'empty'`/`'in_use'` em minúsculas, violando `tubs_status_check` (`'IN_USE'`, `'EMPTY'`). Além disso `Inventory.tsx` não passa `employeeId`/`terminalId`, enviando `00000000-...`. |
| *"RPC `complete_production_batch` com consumo atômico homologada"* | Faz `UPDATE ingredients` manual **+** `INSERT inventory_movements ('OUT')` (que dispara `update_stock_on_movement`), causando **baixa de 200%**, sem conversão de unidades (`g` vs `kg`), sem `FOR UPDATE`, sem `SET search_path`, e aceita concluir lote `CANCELLED`. |
| *"Gestão de Caixa homologada"* | `cashRegisterService.ts` usa `'open'/'closed'`, `'sangria'/'suprimento'` e `'money'/'pix'` em inglês, quebrando CHECK constraints e zerando Dinheiro/PIX no fechamento; `NewOrder.tsx` permite vender sem caixa aberto. |
| *"Balança WebSerial operacional (Toledo/Filizola/Urano)"* | `WeightSelectionModal.tsx` nunca re-inscreve no `WebSerialScaleAdapter` após conectar (`useEffect` sem `isSerialConnected`), e bloqueia entrada manual. |
| *"Zero mocks em telas centrais e 0 erros TypeScript"* | `CostAnalysis.tsx` ainda faz fallback silencioso para `STATIC_RECIPES`/`STATIC_PRODUCTS` de `constants.ts`; `tsconfig.json` tem `strict` desligado e faltam `@types/react`; 2 suítes de teste nem rodam por importar `.js` inexistente. |

---

## 2. Top Achados Críticos (Bloqueadores P0)

1. **[P0-01] Backdoor de Autenticação, PINs em Texto Puro e Bypass via `localStorage`** (`contexts/AuthContext.tsx`, `components/ProtectedRoute.tsx`, `pages/Login.tsx`, `pages/Employees.tsx`, `components/SwitchUserModal.tsx`, `components/NewBatchModal.tsx`, `tests/*.mjs`)
   - **Brecha:** `AuthContext.tsx:L112` aceita senha literal `'admin123'` ou o `pin_code` como senha se `signInWithPassword` falhar; `localStorage` guarda o objeto completo do usuário (incluindo `pin_code` em claro) e `ProtectedRoute` confia cegamente nele sem validar sessão/JWT no Supabase; `Login.tsx:L289-331` exibe botões com PINs `1234`, `5678`, `9999` (Admin!) em qualquer ambiente.
   - **Correção:** Remover backdoor `'admin123'` e fallback de PIN no login por email; remover botões de PIN demo em produção; autenticar PIN exclusivamente via RPC server-side com hash (`pgcrypto`/bcrypt) emitindo JWT real (ou token assinado) e nunca retornar/armazenar `pin_code` no frontend.

2. **[P0-02] RLS Permissivo (`USING (true)`), RPCs `SECURITY DEFINER` Expostas a `anon` e Escalação de Privilégio** (`supabase_sprint1_security_and_schema.sql`, `supabase_formulation_module.sql`, `pg_policies` live, `pages/Employees.tsx`, `contexts/AuthContext.tsx`)
   - **Brecha:** Qualquer portador da `anon` key pública (embutida no bundle) pode ler `employees.pin_code`, alterar preços em `products`, manipular estoque, forjar `audit_logs` e executar `finalize_sale`, `cancel_sale`, `complete_production_batch` e `reconcile_tub`. Na UI, `hasRole` (`AuthContext.tsx:L182`) concede acesso irrestrito a `Gerente`, e `Employees.tsx` permite que `Gerente` crie/promova/altere PIN de `Administrador`.
   - **Correção:** Exigir JWT autenticado em todas as políticas RLS com RBAC baseado em claims/tabela `employees.auth_user_id`; revogar `EXECUTE` da role `anon` nas 4 RPCs críticas; restringir gestão de `Administrador` apenas a `Administrador` no frontend e no Postgres.

3. **[P0-03] Baixa Dupla de Estoque (200%) + Falta de Conversão de Unidades + Violação de CHECK em Estoque/Produção** (`supabase_formulation_module.sql:L80-221`, `schema.sql:L201,L396-398`, `services/productionService.ts`, `services/inventoryService.ts`)
   - **Brecha:** `complete_production_batch` e `inventoryService.recordMovement` executam `UPDATE ingredients` manual **e** `INSERT inventory_movements` (que dispara `update_stock_on_movement`), duplicando a dedução; não convertem `g/ml` para `kg/L` (erro de 1000x a 2000x); `inventoryService` envia `'LOSS'`/`'ADJUST'` contra `CHECK ('IN','OUT','ADJUSTMENT')`.
   - **Correção:** Centralizar mutações de estoque exclusivamente em RPCs transacionais com `SELECT ... FOR UPDATE`, `SET search_path = public`, conversão rigorosa de unidades/densidade e **uma única** atualização de `current_stock`.

4. **[P0-04] Módulo de Caixa Incompatível com Constraints Vivas e Contabilidade Quebrada + Vendas Sem Caixa** (`services/cashRegisterService.ts`, `pages/NewOrder.tsx`, `hooks/usePOS.ts`)
   - **Brecha:** `'open'/'closed'` vs `'OPEN'/'CLOSED'`; `'sangria'/'suprimento'` vs `'SUPPLY'/'BLEED'`; `'money'/'pix'` vs `'DINHEIRO'/'PIX'` (zera vendas em dinheiro e PIX); ignora `change_amount`; soma pedidos `'Cancelled'`; PDV permite finalizar venda sem sessão de caixa aberta.
   - **Correção:** Padronizar enums com o banco, agregar fechamento via RPC no PostgreSQL descontando troco e excluindo cancelados, e bloquear checkout no PDV e na RPC `finalize_sale` sem `session_id` aberto.

5. **[P0-05] Brechas Financeiras em `finalize_sale`, `CheckoutModal.tsx`, `orderService.ts` e `generate_order_number`** (`finalize_sale` live, `components/CheckoutModal.tsx`, `services/orderService.ts`, `hooks/usePOS.ts`)
   - **Brecha:** `payments: []` burla validação de pagamento em `finalize_sale`; `discount` aceita negativos e 100%; `tare_weight` confiado ao cliente; `change_amount` fica corrompido ao remover pagamentos no `CheckoutModal` (e Cartão/PIX podem gerar troco); falta lock síncrono anti-duplo-clique + `idempotency_key` gerada por tentativa no `orderService`; `generate_order_number` usa `COUNT(*) + 1` (colisão sob concorrência).
   - **Correção:** Exigir pagamentos não vazios quando `total > 0`, validar `discount >= 0` e permissões, ler `tare_weight` do banco, recalcular troco dinamicamente, usar `useRef` lock + `idempotency_key` persistida por tentativa, e usar `SEQUENCE` em `generate_order_number`.

6. **[P0-06] XSS Armazenado/Refletido via Impressão Térmica em `iframe` Same-Origin** (`services/printer/ReceiptPrinterAdapter.ts`, `components/CheckoutModal.tsx`)
   - **Brecha:** `frameDoc.write(receiptHtml)` interpola nome de produto, sabores, operador, endereço e loja sem escape HTML em `iframe` sem `sandbox`, permitindo leitura do `localStorage` (incluindo `pin_code`).
   - **Correção:** Escapar todo conteúdo dinâmico (`escapeHtml`), usar `srcdoc`/DOM APIs seguras com `sandbox` e CSP restritivo.

7. **[P0-07] Injeções de Dados: PostgREST Filter Injection e CSV Formula Injection** (`services/customerService.ts:L33-38`, `pages/Reports.tsx:L60-79`)
   - **Brecha:** `.or()` interpola `query` diretamente em `customerService`; exportação CSV em `Reports.tsx` não neutraliza prefixos `=`, `+`, `-`, `@`, `\t`, `\r` (CWE-1236).
   - **Correção:** Migrar busca de clientes para RPC parametrizada e sanitizar células CSV com apóstrofo preventivo + escape RFC-4180 + BOM `\uFEFF`.

8. **[P0-08] Precificação Divergente (Modal × Carrinho × RPC), Bug no `+` do Carrinho e Operador Hardcoded no PDV** (`components/ScoopSelectionModal.tsx`, `components/WeightSelectionModal.tsx`, `hooks/usePOS.ts`, `pages/NewOrder.tsx`, `components/POSLayout.tsx`)
   - **Brecha:** `usePOS.addScoopItem` ignora tabela progressiva e adicional premium; `updateItemQuantity` descarta `scoopCount` ao incrementar item `SCOOP`; `addWeightItem` ignora `container.price`; `NewOrder.tsx` e `usePOS.ts` ignoram `useAuth()`, atribuindo vendas ao 1º funcionário alfabético e imprimindo `"Operador PDV"`.
   - **Correção:** Unificar cálculo via `pricing_rules` em helper compartilhado, guardar preço unitário composto no item, integrar `useAuth()` no PDV e imprimir os totais autoritativos da RPC.

9. **[P0-09] Quebra Completa de Cubas (`tubs`), Produção e Rastreabilidade por UUID Nulo** (`reconcile_tub` live, `services/tubService.ts`, `services/productionService.ts`, `components/CompleteBatchModal.tsx`, `components/ReconcileTubModal.tsx`, `pages/Inventory.tsx`)
   - **Brecha:** `reconcile_tub` e `tubService` violam `tubs_status_check` (minúsculas vs MAIÚSCULAS); `completeBatchWithTubs` envia `'COLD_STORAGE'` fora de transação e silencia falha; `createBatch` seleciona colunas inexistentes `yield_quantity, yield_unit`; `productId` é perdido impedindo geração de cubas; `Inventory.tsx` e `CompleteBatchModal.tsx` enviam `00000000-0000-0000-0000-000000000000`.
   - **Correção:** Alinhar `TubStatus` em MAIÚSCULAS, mover criação de cubas para dentro da RPC `complete_production_batch`, preservar `product_id`, corrigir select de `recipes` (`yield`) e exigir `user.id`/terminal válidos.

10. **[P0-10] Falhas Matemáticas, Físico-Químicas e de Persistência no Motor de Formulação e Receitas** (`services/formulationEngine.ts`, `services/ingredientTechnicalService.ts`, `services/recipeService.ts`, `pages/Recipes.tsx`, `pages/Ingredients.tsx`)
    - **Brecha:** `formulationEngine` divide itens em `g`/`ml` por 1000 ignorando `ingredients.unit` e densidade no custo, propaga `NaN`/`Infinity` sem `dataErrors`, usa `pac_factor` errado na lactose e heurística `> 5` que destrói sal/álcool/edulcorantes; `ingredientTechnicalService` força `density_g_ml = 1.0` quebrando a trava de segurança; `recipeService.updateRecipeItems` faz `DELETE`+`INSERT` não atômico e `createManufacturingFormula` envia `actual_mass_g` (ausente nas migrations) e `yield` decimal em coluna `INTEGER`; `Recipes.tsx` nunca troca os dados ao clicar na aba `COMMERCIAL_ASSEMBLY`.
    - **Correção:** Passar `ingredientUnit` e densidade no cálculo de custo, validar `Number.isFinite`, corrigir fórmulas PAC/POD, preservar `density_g_ml: null`, criar RPC atômica `replace_recipe_items`, migrar `yield` para `NUMERIC` e sincronizar `useRecipes` com a aba ativa.

11. **[P0-11] Balança Serial WebSerial Inoperante** (`components/WeightSelectionModal.tsx`, `services/scale/index.ts`, `services/scale/WebSerialScaleAdapter.ts`)
    - **Brecha:** `WeightSelectionModal` não re-assina ao trocar para `WebSerialScaleAdapter`; `useManual()` vaza porta aberta; `WebSerialScaleAdapter.disconnect()` sofre race condition entre `reader.cancel()` e `port.close()` antes de `releaseLock()` e ignora sinal negativo.
    - **Correção:** Re-assinar por `isSerialConnected` / evento do `ScaleManager`, fechar porta adequadamente e validar leituras negativas/instáveis.

12. **[P0-12] Relatórios Distorcidos, Mocks Ativos, Suíte de Testes Mutando Produção e Exposição de `GEMINI_API_KEY` / CVEs** (`services/reportService.ts`, `pages/Reports.tsx`, `pages/Dashboard.tsx`, `pages/CostAnalysis.tsx`, `tests/*.mjs`, `vite.config.ts`, `package.json`)
    - **Brecha:** Relatórios incluem vendas canceladas (incluindo as geradas pelos testes em produção!) e sofrem truncamento de 1.000 linhas; `CostAnalysis` mascara falhas com dados mock de `constants.ts`; `vite.config.ts` injeta `GEMINI_API_KEY` no bundle client-side; `npm audit` reporta 16 CVEs.
    - **Correção:** Filtrar `status <> 'Cancelled'`, agregar via RPC SQL, remover fallbacks mock, proibir execução de testes em produção, remover `GEMINI_API_KEY` de `vite.config.ts` e atualizar dependências.

---

## 3. Auditoria Detalhada Arquivo por Arquivo

### 3.1 Infraestrutura, Configuração, Build, PWA e Núcleo (21 arquivos)

#### 1. `f:\sorveteria\package.json` (30 linhas)
- **Propósito:** Manifesto de dependências e scripts Vite/React.
- **Achados:**
  - **[ALTO] Segurança / Supply Chain (`L11-29`):** `npm audit` detectou **16 vulnerabilidades** (1 Crítica: `cross-spawn 7.0.0–7.0.6`; 11 Altas: `react-router-dom` / `react-router` 7.9.6, `vite` 6.2.0, `rollup`, `ws`, `js-yaml`, `minimatch`, `flatted`, `brace-expansion`, `source-map-js`; 3 Moderadas; 1 Baixa). Em produção (`--omit=dev`), restam 10 vulnerabilidades (1 Crítica, 7 Altas).
  - **[ALTO] Dependências / Build (`L24`):** `lucide-react` (`^1.46.0`) é importado em múltiplos componentes/páginas de runtime, porém está declarado em `devDependencies` em vez de `dependencies`.
  - **[MÉDIO] Tipagem / DX (`L18-29`):** Ausência de `@types/react` e `@types/react-dom` e ausência de scripts `"typecheck"`, `"lint"` e `"test"` — `npx tsc --noEmit --strict` falha com dezenas de `TS7016`/`TS7026` por falta das definições de tipo do React.
  - **Correção:** Mover `lucide-react` para `dependencies`, instalar `@types/react` e `@types/react-dom` compatíveis com React 19, executar `npm audit fix` / atualizar `react-router-dom` e `vite`, e adicionar scripts `typecheck` e `test`.

#### 2. `f:\sorveteria\tsconfig.json` (30 linhas)
- **Propósito:** Configuração do compilador TypeScript.
- **Achados:**
  - **[ALTO] Qualidade / Type Safety (`L2-28`):** `"strict": true` está ausente (assim como `noImplicitAny`, `strictNullChecks`, `noUnusedLocals`). Isso mascara centenas de usos de `any`, acessos nulos sem guarda e incompatibilidades com `database.types.ts` que justificavam a falsa alegação de "0 erros de TypeScript".
  - **Correção:** Habilitar `"strict": true` e corrigir progressivamente as tipagens após instalar `@types/react`.

#### 3. `f:\sorveteria\vite.config.ts` (34 linhas)
- **Propósito:** Configuração do bundler Vite e chunking.
- **Achados:**
  - **[ALTO] Segurança / Vazamento de Segredo (`L6, L13-16`):** `loadEnv(mode, '.', '')` carrega todas as variáveis de `.env`/`.env.local` (sem exigir prefixo `VITE_`) e `define` embute `process.env.API_KEY` e `process.env.GEMINI_API_KEY` diretamente no código JavaScript público do cliente (`dist/`), embora o arquivo `.env` local contenha uma `GEMINI_API_KEY` de 19 caracteres e nenhuma linha do código utilize Gemini!
  - **[MÉDIO] Segurança / Headers (`L8-11`):** `server.host: '0.0.0.0'` expõe o dev server na rede local; não há configuração de headers HTTP de segurança (CSP, `X-Frame-Options`, `Referrer-Policy`) para preview/deploy.
  - **Correção:** Remover `process.env.API_KEY` e `process.env.GEMINI_API_KEY` de `vite.config.ts` (e remover `GEMINI_API_KEY` se não for usada; chamadas a APIs com chave privada devem ficar em Edge Function), e configurar headers de segurança no servidor/hospedagem.

#### 4. `f:\sorveteria\.env`, `f:\sorveteria\.env.local`, `f:\sorveteria\.env.example` (3 arquivos)
- **Propósito:** Variáveis de ambiente locais e template de exemplo.
- **Achados:**
  - **[MÉDIO] Configuração / Higiene de Ambiente:** `.env` e `.env.local` não estão versionados no Git (`git ls-files` retornou apenas `.env.example`, protegido pelo `.gitignore`), mas ambos existem com `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` e `GEMINI_API_KEY` (não usada). `.env.example` (`3 linhas`) não documenta variáveis de teste isolado (`TEST_SUPABASE_URL`) nem flags de ambiente (`VITE_ENABLE_DEMO_PINS`), e `README.md` (`L18`) ainda instrui configurar `GEMINI_API_KEY`.
  - **Correção:** Remover `GEMINI_API_KEY` não utilizada de `.env`/`.env.local` (ou movê-la exclusivamente para backend/Edge Functions caso venha a ser usada) e atualizar `.env.example`.

#### 5. `f:\sorveteria\.gitignore` (27 linhas)
- **Propósito:** Exclusões de rastreamento Git.
- **Achados:**
  - **[BAIXO] Higiene (`L13-16`):** Protege corretamente `*.local`, `.env` e `.env.*` (mantendo `!.env.example`), porém não ignora arquivos binários/documentos temporários operacionais ou backups de planilhas, permitindo que `public/BASE BRANCA 3.xlsm` fosse versionado e exposto em build público.

#### 6. `f:\sorveteria\tailwind.config.js` (54 linhas) & `f:\sorveteria\postcss.config.js` (6 linhas)
- **Propósito:** Pipeline CSS local Tailwind v3 + PostCSS.
- **Achados:**
  - **[BAIXO] Manutenibilidade (`tailwind.config.js:L17-30`):** A paleta define `primary: '#3B82F6'` (azul) enquanto `index.html:L7` e `public/manifest.json:L8` usam `theme_color: '#10b981'` (esmeralda) e diversas páginas usam `bg-emerald-*` e `text-[#0d1b14]` hardcoded; `postcss.config.js` sem defeitos.
  - **Correção:** Unificar tokens de cor no `tailwind.config.js`.

#### 7. `f:\sorveteria\metadata.json` (4 linhas) & `f:\sorveteria\README.md` (20 linhas)
- **Propósito:** Metadados de template AI Studio e instruções iniciais.
- **Achados:**
  - **[BAIXO] Documentação (`README.md:L1-20`):** Ainda contém template padrão do Google AI Studio (`View your app in AI Studio`, instrução `Set the GEMINI_API_KEY`) e não documenta setup do Supabase, migrations, usuários nem execução dos testes.
  - **Correção:** Reescrever `README.md` com arquitetura real, setup de ambiente e comandos válidos.

#### 8. `f:\sorveteria\index.html` (28 linhas)
- **Propósito:** HTML raiz do SPA/PWA.
- **Achados:**
  - **[MÉDIO] Acessibilidade (WCAG 1.4.4) (`L5`):** `maximum-scale=1.0, user-scalable=no` impede zoom por usuários com baixa visão.
  - **[MÉDIO] Bug de Tema Escuro (`L24`):** Não possui script inline de bootstrap lendo `localStorage.getItem('theme')`, fazendo o modo escuro configurado em `Settings.tsx` ser perdido em todo refresh.
  - **[BAIXO] Offline / PWA (`L13-22`):** Carrega fontes `Nunito Sans`, `Varela Round` e `Material Symbols Outlined` via Google Fonts CDN; em falha de internet no PDV, todos os ícones da UI quebram exibindo texto cru (ex.: `"shopping_cart"`, `"point_of_sale"`). Também usa tag obsoleta `apple-mobile-web-app-capable` (`L8`).
  - **Correção:** Permitir zoom, injetar bootstrap de tema, hospedar fontes/ícones localmente para operação offline real.

#### 9. `f:\sorveteria\index.tsx` (16 linhas) & `f:\sorveteria\index.css` (47 linhas)
- **Propósito:** Mount do React 19 e estilos globais Tailwind.
- **Achados:**
  - Sem erros críticos (`index.css` está em UTF-8 válido com diretivas Tailwind e scrollbar customizada; `index.tsx` valida `rootElement` e monta `<App />` em `React.StrictMode`).
  - **[BAIXO] UX (`index.css:L8`):** Não há fallback de fontes locais nem tratamento para `prefers-reduced-motion`.

#### 10. `f:\sorveteria\public\manifest.json` (18 linhas) & `f:\sorveteria\public\favicon.svg` (19 linhas) & `f:\sorveteria\public\BASE BRANCA 3.xlsm`
- **Propósito:** Manifesto PWA, ícone SVG e planilha Excel em `public/`.
- **Achados:**
  - **[ALTO] Bug Funcional PWA (`public/manifest.json:L5`):** `"start_url": "/pos"` conflita com `HashRouter` (`App.tsx:L32`)! Ao abrir o PWA instalado em servidores estáticos sem rewrite para `index.html`, `/pos` retorna **HTTP 404** (a rota correta em HashRouter é `/#/pos` ou `/`).
  - **[ALTO] Exposição de Propriedade Intelectual (`public/BASE BRANCA 3.xlsm`):** Planilha Excel com macros (`.xlsm`) contendo formulações proprietárias está dentro de `public/`, sendo copiada integralmente para o build de produção e servida publicamente sem autenticação em `/BASE BRANCA 3.xlsm`.
  - **Correção:** Ajustar `start_url` para `"./#/pos"` (ou `"/"`), e mover `BASE BRANCA 3.xlsm` para fora de `public/` (ou remover do repositório público). `favicon.svg` sem defeitos.

#### 11. `f:\sorveteria\App.tsx` (165 linhas)
- **Propósito:** Configuração de rotas lazy-loaded e controle de acesso por papel.
- **Achados:**
  - **[ALTO] Segurança / RBAC (`L51, L78, L114, L123, L132, L141, L150`):**
    - `/settings` (`L150`), `/employees` (`L132`) e `/audit-logs` (`L141`) permitem `'Gerente'`, contradizendo a matriz descrita em `Employees.tsx:L356` (`"Operação completa sem configurações avançadas"`).
    - `/products` (`L78`) libera `'Caixa'`, porém `Products.tsx` não possui modo somente leitura e permite ao caixa editar preços e desativar produtos.
    - `<Route path="/" element={<ProtectedRoute><Navigate to="/dashboard" replace /></ProtectedRoute>} />` (`L40-46`): quando `Caixa` ou `Produção` acessa `/`, é redirecionado para `/dashboard` (restrito a Admin/Gerente) e cai na tela de "Acesso Restrito" em vez da sua rota inicial (`/pos` ou `/production`).
  - **[MÉDIO] Confiabilidade (`L32-160`):** Ausência de `ErrorBoundary` envolvendo `<Suspense>` e `<Routes>` — qualquer falha de carregamento de chunk lazy (ex.: rede instável ou novo deploy) ou erro de renderização derruba o aplicativo inteiro com tela branca.
  - **Correção:** Criar redirecionamento dinâmico por perfil na rota `/`, restringir `/settings` e `/employees` (nível admin) adequadamente, e adicionar `ErrorBoundary` global com botão de recarregar.

#### 12. `f:\sorveteria\constants.ts` (262 linhas)
- **Propósito:** Dados estáticos de demonstração legados (`PRODUCTS`, `INVENTORY_ITEMS`, `EMPLOYEES`, `INGREDIENTS`, `RECIPES`, etc.).
- **Achados:**
  - **[ALTO] Risco de Contaminação por Mocks (`L1-262`):** Embora auditorias anteriores afirmassem "Zero Mocks", `pages/CostAnalysis.tsx:L6,L56-57` ainda importa `RECIPES as STATIC_RECIPES` e `PRODUCTS as STATIC_PRODUCTS` e os exibe silenciosamente quando o banco falha ou retorna vazio.
  - **[MÉDIO] Qualidade (`L11,L18,L25,L32,L39,L46,L53,L60,L67,L74`):** Contém URLs externas voláteis (`lh3.googleusercontent.com/aida-public/...`, `picsum.photos`) e o restante das constantes é código morto.
  - **Correção:** Remover o uso em `CostAnalysis.tsx` e eliminar `constants.ts` (ou isolá-lo exclusivamente em fixtures de teste).

#### 13. `f:\sorveteria\types.ts` (179 linhas)
- **Propósito:** Interfaces TypeScript de domínio e formulação.
- **Achados:**
  - **[MÉDIO] Divergência de Contrato (`L92-126`):** `IngredientTechnicalProfile.density_g_ml` é tipado como `number` obrigatório (impedindo representar `null` quando desconhecido para líquidos sem assumir `1.0`); `FormulationIngredientItem` omite `ingredientUnit: UnitType` (necessário para cálculo correto de custo); `InventoryItem` (`L17-24`), `SalesData`, `TopProduct` e `CostBreakdown` refletem estrutura legada divergente de `database.types.ts`.
  - **Correção:** Tipar `density_g_ml: number | null`, adicionar `ingredientUnit?: UnitType` em `FormulationIngredientItem`, e alinhar tipos de domínio ao schema real.

#### 14. `f:\sorveteria\lib\supabase.ts` (10 linhas)
- **Propósito:** Instanciação do cliente Supabase JS.
- **Achados:**
  - **[ALTO] Type Safety / Segurança (`L1-10`):** `createClient(supabaseUrl, supabaseAnonKey)` não passa o parâmetro genérico `<Database>` (mesmo existindo `lib/database.types.ts`!), anulando qualquer checagem em tempo de compilação de nomes de tabelas, colunas e RPCs (por isso `yield_quantity`, `actual_mass_g` e `reconcile_tub` passaram sem erro de compilação).
  - **[MÉDIO] UX / Resiliência (`L6-8`):** Lança `Error` síncrono no import top-level antes de o React montar se faltarem env vars, gerando tela branca sem mensagem amigável.
  - **Correção:** Importar `Database` e instanciar `createClient<Database>(supabaseUrl, supabaseAnonKey)` após regenerar `database.types.ts`.

#### 15. `f:\sorveteria\lib\database.types.ts` (1.040 linhas)
- **Propósito:** Tipos gerados do schema Supabase.
- **Achados:**
  - **[ALTO] Drift Severo com o Banco Vivo (`L1-1040`):** Comparado com `list_tables` do banco em produção, **faltam completamente** no `database.types.ts`:
    - Tabelas: `ingredient_technical_profiles`, `loyalty_transactions`, `pricing_rules`, `production_batches`, `stock_losses`, `tub_reconciliations`.
    - Colunas: `recipes` (`name`, `recipe_type`, `base_type`, `target_weight_g`, `version`, `status`, `target_*`, `*_tolerance*`, `actual_mass_g`, `calculated_metrics`, `average_scoop_weight_kg`), `products` (`is_premium`, `premium_surcharge`), `orders` (`idempotency_key`, `cancelled_at`, `cancelled_by`, `cancellation_reason`), `tubs` (`batch_id`).
    - Funções RPC: `cancel_sale`, `complete_production_batch`, `reconcile_tub`.
  - **Correção:** Regenerar `lib/database.types.ts` diretamente via CLI/MCP Supabase (`generate_typescript_types`) após consolidar migrations.

---

### 3.2 Autenticação (`contexts/`) (1 arquivo)

#### 16. `f:\sorveteria\contexts\AuthContext.tsx` (211 linhas)
- **Propósito:** Provedor de sessão, login por PIN/Email, troca rápida de usuário e helper `hasRole`.
- **Achados:**
  - **[CRÍTICO] Segurança — Backdoor Hardcoded e Bypass via PIN (`L103-127`):**
    ```ts
    if (!empError && empData && (password === 'admin123' || password === empData.pin_code)) {
    ```
    Se `supabase.auth.signInWithPassword` falhar, aceita `'admin123'` ou o `pin_code` de 4 dígitos como senha para **qualquer** funcionário ativo com e-mail cadastrado, sem sequer criar sessão Supabase Auth nem registrar evento em `audit_logs`!
  - **[CRÍTICO] Segurança — Sessão `localStorage` Forjável + `pin_code` Exposto em Texto Puro (`L33-45, L53-74, L130-145`):**
    - `loginWithPin` consulta `employees` diretamente com `pin_code` em texto puro (`.select('id, name, role, email, pin_code, status')`), salva inclusive `pin_code` em `localStorage` (`gelato_manager_auth_user`), e `useEffect` restaura essa string sem validar assinatura, expiração ou se o funcionário continua ativo no banco.
  - **[CRÍTICO] Segurança — Escalação Implícita para `Gerente` e Falha de `loginWithEmail` como `Administrador` (`L136-142, L180-186`):**
    - `L139`: Se um usuário autenticar no Supabase Auth sem registro correspondente em `employees`, assume `role: 'Administrador'` por fallback!
    - `L182`: `if (user.role === 'Administrador' || user.role === 'Admin' || user.role === 'Gerente') return true;` — `Gerente` ignora `allowedRoles` em todas as rotas (`Employees`, `Settings`, `AuditLogs`).
  - **[ALTO] Funcionalidade / Confiabilidade (`L48-58, L77-83, L161-163`):**
    - `.single()` quebra se dois colaboradores ativos compartilharem o mesmo PIN (não há constraint `UNIQUE` em `pin_code`).
    - Não há rate limiting nem log de `LOGIN_FAILED` em falhas de PIN ou e-mail; falhas de `auditService` são engolidas com `.catch(() => {})`.
    - `switchUser` não registra evento específico de troca de operador nem valida troca quando falha (mantém ou sobrescreve?).
  - **Correção:** Eliminar o fallback `admin123`/PIN em `loginWithEmail`; remover fallback para `'Administrador'` quando não houver registro em `employees`; implementar login por PIN via Edge Function ou RPC com hash (`pgcrypto`) retornando JWT válido do Supabase; remover `pin_code` do tipo e do `localStorage`; restringir bypass de `hasRole` apenas a `'Administrador'` (ou usar permissões explícitas por papel).

---

### 3.3 Banco de Dados: Scripts Versionados + Estado Live PostgreSQL 17 (4 arquivos SQL + Banco Live)

#### 17. `f:\sorveteria\schema.sql` (636 linhas)
- **Propósito:** Schema inicial de tabelas, índices, triggers, views e seeds básicos.
- **Achados:**
  - **[CRÍTICO] Corrupção de Custos em `calculate_recipe_item_cost()` (`L350-365`):** `NEW.cost = (SELECT NEW.quantity * i.cost_per_unit FROM ingredients i ...)` não converte `recipe_items.unit` para `ingredients.unit` (ex.: `500 g` × `R$ 40/kg` grava `cost = R$ 20.000,00`!). Trigger permanece ativo no banco vivo!
  - **[CRÍTICO] Dupla Contagem de Triggers vs RPCs (`L372-398`):** `update_stock_on_movement` (`AFTER INSERT ON inventory_movements`) permanece ativo no banco vivo, subtraindo `current_stock` sem `GREATEST(0, ...)` e entrando em colisão direta com `complete_production_batch` e `inventoryService.recordMovement`.
  - **[ALTO] Bugs em Triggers (`L330-347, L405-427, L430-446`):**
    - `schema.sql:L337` usa `NEW.recipe_id` no `DELETE` (corrigido em `sprint1`, mas ainda errado em `schema.sql`).
    - `calculate_order_total()` (`L405-427`) ainda tem no `schema.sql` o mesmo bug de `NEW.order_id` no `DELETE`.
    - `generate_order_number()` (`L430-446` no `schema.sql` usa `order_number_seq`, mas foi **sobrescrito** no `sprint1` e no **banco vivo** por `SELECT COUNT(*) + 1` — criando race condition de chave duplicada sob requisições simultâneas!).
  - **[ALTO] Ausência de Constraints de Integridade (`L31, L77-80, L186`):** `products.price`, `ingredients.cost_per_unit`, `ingredients.current_stock` e `order_items.unit_price` não possuem `CHECK (>= 0)`. `recipes.yield` (`L94`) é `INTEGER`, impedindo rendimentos fracionários em kg (`10.5`). `recipes` possui `UNIQUE(product_id)` (`L101`), impedindo coexistência de receita comercial e fabricação para o mesmo produto.
  - **[ALTO] Segurança (`L612-621`):** RLS todo comentado no `schema.sql`.

#### 18. `f:\sorveteria\seed.sql` (262 linhas)
- **Propósito:** Carga inicial de produtos, ingredientes e receitas de exemplo.
- **Achados:**
  - **[MÉDIO] Confiabilidade (`L19-260`):** Assume que `categories` e `ingredient_categories` possuem apenas um registro exato por nome, e `INSERT INTO products` / `ingredients` não usa `ON CONFLICT DO NOTHING` (reexecutar duplica todos os produtos e ingredientes); usa URLs externas `lh3.googleusercontent.com/aida-public/...` e `picsum.photos` (`L90-127`).

#### 19. `f:\sorveteria\supabase_sprint1_security_and_schema.sql` (821 linhas)
- **Propósito:** Migration de segurança RLS, expansão PDV V2 e RPC `finalize_sale`.
- **Achados:**
  - **[CRÍTICO] Políticas RLS Completamente Abertas (`L468-579`):** Cria políticas `FOR ALL USING (true) WITH CHECK (true)` e `FOR INSERT WITH CHECK (true)` em **todas** as tabelas financeiras, de funcionários, estoque e auditoria (`employees`, `orders`, `order_payments`, `cash_register_sessions`, `cash_movements`, `audit_logs`, `settings`, `ingredients`, `products`), além de **duplicar** policies (`SELECT` + `ALL`), gerando 50 alertas de performance. Em `tubs` (`L486-487`), cria apenas `SELECT` e omite políticas de escrita.
  - **[CRÍTICO] Race Condition em `generate_order_number` (`L134-156`):** Substituiu `NEXTVAL('order_number_seq')` por `SELECT COUNT(*) + 1 FROM orders WHERE order_number LIKE 'ORD-' || today_str || '-%'` — duas vendas simultâneas geram o mesmo `order_number`, falhando por `UNIQUE` constraint (e ainda tem bug se houver exclusão/lacuna).
  - **[CRÍTICO] Brechas na RPC `finalize_sale` (`L586-806`, e versão expandida no banco vivo):**
    1. Se `p_sale_payload->'payments'` for `null` ou array vazio `[]`, o bloco `IF ... jsonb_array_length(...) > 0` é ignorado e a venda é concluída como `'Delivered'` sem nenhum pagamento (`v_total_paid = 0`)!
    2. `v_discount` não valida `< 0` (desconto negativo aumenta o valor sem validação ou contorna regras) nem limita `v_discount <= v_calculated_subtotal` com autorização de gerente.
    3. `v_item_tare_weight` e `v_item_qty` vêm do payload do cliente sem validar contra `containers.tare_weight` no banco (e na v1 de `sprint1` `v_item_qty <= 0` não tinha `GREATEST(..., 1)`).
    4. Na versão **viva no banco** de `finalize_sale`: a baixa de cubas (`UPDATE public.tubs ...`) só ocorre **dentro do loop de sabores quando `is_premium = true`** (sabores comuns nunca são descontados!) e ainda filtra `WHERE status IN ('in_use', 'active')` em **minúsculas**, enquanto `tubs_status_check` exige `'IN_USE'` em **MAIÚSCULAS** — logo, na prática, **nenhuma cuba é abatida no PDV**!
    5. `finalize_sale` não verifica se `v_session_id` pertence a uma sessão `'OPEN'` nem exige `v_session_id IS NOT NULL`.
  - **[MÉDIO] Confiabilidade (`L215-234`):** `v_products_with_cost` faz `LEFT JOIN recipes r ON r.product_id = p.id` sem filtrar `r.is_active = true`, podendo duplicar linhas de produtos se houver versões inativas de receita.

#### 20. `f:\sorveteria\supabase_formulation_module.sql` (221 linhas)
- **Propósito:** Migration do módulo de formulação técnica e RPC `complete_production_batch`.
- **Achados:**
  - **[CRÍTICO] Baixa Dupla (200%) + Erro de Unidade (1000x) + `search_path` Mutável + Sem `FOR UPDATE` em `complete_production_batch` (`L80-221`):**
    1. Executa `UPDATE public.ingredients SET current_stock = GREATEST(0.0, current_stock - v_consumed_qty)` (`L134-137`) **seguido** de `INSERT INTO public.inventory_movements (... 'OUT', v_consumed_qty ...)` (`L140-156`), que aciona o trigger `update_stock_on_movement` e subtrai `v_consumed_qty` **pela segunda vez** (sem `GREATEST`, permitindo estoque negativo).
    2. `v_consumed_qty := ROUND(v_item.quantity * v_ratio, 3)` não converte `ri.unit` (ex.: `g`, `ml`) para `ingredients.unit` (ex.: `kg`, `L`), e `v_item_cost` multiplica `v_consumed_qty * cost_per_unit` na unidade errada (erro de 1000x).
    3. Não valida `p_produced_quantity > 0` nem `p_loss_quantity >= 0` (`p_loss_quantity` negativo diminui `v_ratio` ou soma estoque).
    4. `SELECT * INTO v_batch FROM production_batches WHERE id = p_batch_id` (`L101`) não usa `FOR UPDATE` e só bloqueia `status = 'COMPLETED'` (`L106`), permitindo concluir um lote `CANCELLED` e permitindo race condition em duplo clique.
    5. Função `SECURITY DEFINER` **sem `SET search_path = public`** (confirmado no Advisor `0011_function_search_path_mutable` do banco vivo).
    6. **Drift com `productionService.ts`:** A RPC não cria as cubas; isso ficou fora da transação em `completeBatchWithTubs`.
  - **[ALTO] Segurança (`L68-76`):** Policy `"Allow write access to authenticated users"` em `ingredient_technical_profiles` autoriza explicitamente `auth.role() = 'anon'` (`OR auth.role() = 'anon'`), e gera alerta `0003_auth_rls_initplan` por não encapsular `(select auth.role())`.

#### Estado Consolidado do Banco Vivo (`odcqfmkmfasptnqzypcl` — PostgreSQL 17.6)
- **Drift Estrutural Grave vs Git:** As tabelas `pricing_rules`, `production_batches`, `stock_losses`, `tub_reconciliations`, `loyalty_transactions`, além de colunas em `recipes` (`*_tolerance*`, `actual_mass_g`, `average_scoop_weight_kg`), `products` (`is_premium`, `premium_surcharge`), `orders` (`idempotency_key`, `cancelled_*`), `tubs` (`batch_id`), `ingredient_technical_profiles` (`validated_by`, `manufacturer`, `effective_pac_mode`), e as RPCs `cancel_sale`, `reconcile_tub` e versão 2 de `finalize_sale` existem no banco vivo **mas não possuem scripts SQL correspondentes no repositório Git**. Um restore em ambiente novo usando os `.sql` do repo **quebrará o sistema inteiro** (inviabilizando o `DISASTER_RECOVERY.md`).
- **Bugs Verificados Diretamente nas Funções Vivas do Banco:**
  - `reconcile_tub`: grava `status = 'empty'` / `'in_use'` (minúsculas) violando `tubs_status_check` (`'IN_USE'`, `'EMPTY'`). **Falha garantida em runtime!** Além disso não valida `p_physical_weight_kg >= 0` nem faz `FOR UPDATE`.
  - `cancel_sale`: executável por `anon`; se `p_cancelled_by` for inválido, prossegue silenciosamente gravando `cancelled_by = NULL`; não estorna estoque de cubas nem registra reversão em sessões de caixa abertas; aceita cancelar pedidos com `status` diferente de `'Delivered'` ou sem razão válida.
  - **Advisors de Segurança Live:** 1 `function_search_path_mutable` (`complete_production_batch`) + 4 `anon_security_definer_function_executable` + 4 `authenticated_security_definer_function_executable`.
  - **Advisors de Performance Live:** 27 FKs sem índice (incluindo `audit_logs`, `cash_movements`, `orders`, `order_items`, `production_batches`, `stock_losses`, `tubs`, `tub_reconciliations`), 50 políticas permissivas redundantes e 22 índices não utilizados.

---

### 3.4 Serviços — Core, PDV, Impressora e Balanças (13 arquivos)

> **Observação transversal:** Todos os serviços Supabase usam o cliente não tipado de `lib/supabase.ts` e operam sob políticas RLS abertas (`USING (true)`).

#### 21. `f:\sorveteria\services\auditService.ts` (108 linhas)
- **Propósito:** Consulta e gravação de eventos na tabela `audit_logs`.
- **Achados:**
  - **[ALTO] Segurança (`L69-94`):** `recordAuditLog` insere diretamente de cliente `anon` aceitando `employeeId`, `action`, `entity` e `details` arbitrários (risco de spoofing/log flooding), e não envia `terminal_code`.
  - **[ALTO] Confiabilidade (`L88-91`):** Erro no `insert` é capturado e retorna `null` silenciosamente, perdendo eventos de segurança sem aviso.
  - **[ALTO] Bug de Timezone (`L49-54`):** Concatena `T00:00:00.000Z` / `T23:59:59.999Z` (UTC) nas datas de filtro local `YYYY-MM-DD`, excluindo vendas/eventos de 21:00–23:59 BRT (`UTC-3`).
  - **[MÉDIO] Confiabilidade (`L58-61`):** `getAuditLogs` retorna `[]` em caso de erro de consulta, exibindo falso vazio.
  - **[MÉDIO] Contrato (`L3-16`):** `AuditLogItem` declara `terminal_id`, mas a coluna real é `terminal_code` (logo sempre `undefined`).
  - **[BAIXO] Qualidade (`L10, L30, L38, L73, L85-86, L99-107`):** Uso de `any` em `details`, `limit` sem sanitização, `.select().single()` desnecessário na inserção e `logSecurityEvent` como wrapper idêntico sem metadados de severidade.
  - **Correção:** Gravar auditoria via RPC `SECURITY DEFINER` autenticada, propagar erros de leitura/gravação, converter datas respeitando timezone local e usar `terminal_code`.

#### 22. `f:\sorveteria\services\cashRegisterService.ts` (239 linhas)
- **Propósito:** Abertura, movimentações (sangria/suprimento), resumo e fechamento de caixa.
- **Achados:**
  - **[CRÍTICO] Mismatch de Enum Zera Dinheiro e PIX (`L178-189`):** Compara `p.payment_method === 'money'` e `'pix'`, mas o banco e `orderService` gravam `'DINHEIRO'`, `'PIX'`, `'CARTAO_DEBITO'`, `'CARTAO_CREDITO'`, `'VALE_REFEICAO'`, `'OUTRO'`. Assim `totalSalesMoney` e `totalSalesPix` ficam sempre `R$ 0,00`, jogando tudo para `totalSalesCard` e corrompendo `expectedCashInDrawer`.
  - **[CRÍTICO] Troco (`change_amount`) Não Descontado (`L150-156, L178-192`):** Soma `p.amount` bruto sem selecionar nem subtrair `change_amount`.
  - **[CRÍTICO] Pedidos Cancelados Contabilizados no Fechamento (`L150-156`):** Não filtra `.neq('status', 'Cancelled')`.
  - **[CRÍTICO] Violação de CHECK Constraints (`L27, L61, L78, L93, L167, L169, L221`):** Envia `status: 'open'/'closed'` contra `CHECK ('OPEN','CLOSED')` e `movement_type: 'sangria'/'suprimento'` contra `CHECK ('SUPPLY','BLEED')`.
  - **[ALTO] Race Condition TOCTOU e Não-Atomicidade em `openSession` (`L43-85`):** Sem índice único parcial para sessão aberta por terminal nem transação com o lançamento inicial; `employeeId` vazio gera erro UUID `22P02`; não valida `initialAmount >= 0`.
  - **[ALTO] Erro Silenciado em `getSessionSummary` Corrompe `closeSession` (`L145-160, L214-227`):** `movErr` e `ordErr` apenas logam no console, e `closeSession` grava o valor zerado como `closing_expected_amount`.
  - **[ALTO] Concorrência e Validação em `closeSession`/`addCashMovement` (`L90-122, L209-238`):** Sem `FOR UPDATE`, sem `.eq('status', 'OPEN')`, `NaN` burla `amount <= 0`, sobrescreve `notes` da abertura.
  - **[ALTO] Filtro Frágil por Substring (`L169`):** `!m.reason.includes('Fundo de troco inicial')` — ignora suprimentos legítimos ou lança `TypeError` se `reason` for null.
  - **[MÉDIO] Escalabilidade e Auditoria (`L140-203`):** Truncamento de 1.000 linhas do PostgREST, aritmética floating-point JS, ausência de registros em `audit_logs` (`CASH_OPEN`, `CASH_CLOSE`, etc.) e `(p: any)`.
  - **Correção:** Migrar abertura, resumo, sangria/suprimento e fechamento para RPCs atômicas com `FOR UPDATE`, `SUM(NUMERIC)`, enums alinhados ao banco, desconto de `change_amount` e exclusão de `'Cancelled'`.

#### 23. `f:\sorveteria\services\customerService.ts` (119 linhas)
- **Propósito:** Busca, cadastro e extrato de fidelidade de clientes.
- **Achados:**
  - **[CRÍTICO] PostgREST Filter Injection (`L33-38`):** `.or(\`name.ilike.%${query}%,phone.ilike.%${query}%\`)` interpola input cru. Permite injetar filtros arbitrários (`,`, `.`, `(`) e quebra busca por telefone formatado `(11) 9...`.
  - **[ALTO] Violação LGPD (`L35, L58`):** Executa `.select('*')` expondo PII completa em busca de balcão apesar do comentário "minimização LGPD".
  - **[ALTO] Divergência de Schema (`L3-24, L59, L88, L107`):** Referencia `cpf`, `points`, `last_visit` e `loyalty_transactions` ausentes em `schema.sql` e `database.types.ts` (e `getCustomers` ordena por `updated_at` em vez de `last_visit`).
  - **[MÉDIO] Validação e Erros (`L40-43, L62-65, L77-100, L112-115`):** Não valida `name.trim()`, retorna `[]` em erros de consulta, `return data as any`, e todo o arquivo é código morto (nunca importado no app).
  - **Correção:** Substituir `.or()` por RPC SQL parametrizada com projeção mínima, propagar erros e alinhar schema/migrations.

#### 24. `f:\sorveteria\services\orderService.ts` (254 linhas)
- **Propósito:** Finalização/cancelamento de vendas e leitura de catálogo PDV.
- **Achados:**
  - **[ALTO] Idempotência Quebrada (`L83`):** Gera `idempotency_key` aleatória (`Date.now() + Math.random()`) dentro de `finalizeSale` quando o chamador não envia, anulando a proteção contra duplo clique e retry.
  - **[ALTO] Fallback Silencioso para `'DINHEIRO'` (`L72-91`):** `methodMap[p.payment_method] || 'DINHEIRO'` omite `'VALE_REFEICAO'` e `'OUTRO'` e converte qualquer método desconhecido para dinheiro em espécie.
  - **[ALTO] Confiança no Cliente (`L30-39, L70-123`):** Repassa `discount`, `tare_weight` e `employeeId`/`p_cancelled_by` sem validação mínima (nem `reason.trim()` em `cancelSale`), confiando em valores arbitrários.
  - **[MÉDIO] Tratamento de Erro & Contratos (`L11-39, L110-168`):** `getPricingRules` retorna `[]` em erro (inconsistente com os demais métodos); `FinalizeSalePayload` omite `notes`; `cancelSale`, `getPricingRules` e `getOrderById` não são usados na UI.
  - **[BAIXO] Qualidade (`L95, L103, L139, L212`):** `as any`, falta ordenação secundária determinística em `getContainers`.
  - **Correção:** Exigir `idempotency_key` gerada por tentativa no modal/hook, lançar erro para `payment_method` inválido, incluir todas as formas válidas, propagar erro em `getPricingRules` e validar payloads.

#### 25. `f:\sorveteria\services\productService.ts` (107 linhas)
- **Propósito:** CRUD de produtos e consulta da view `v_products_with_cost`.
- **Achados:**
  - **[ALTO] Contrato Inseguro (`L8-13, L31-40`):** `ProductWithCost extends Product` promete `sale_type`, `category_id`, `is_flavor`, `stock_trackable` que **não existem** na view `v_products_with_cost`.
  - **[ALTO] Segurança / Validação / Auditoria (`L59-94`):** Mutação direta sem RBAC, sem whitelist contra mass-assignment, sem checagem `price >= 0` e sem registro em `audit_logs`.
  - **[MÉDIO] Lógica & Duplicação (`L16-28, L33, L43-56, L84-107`):** View não filtra `r.is_active = true`; `deleteProduct` não checa cubas ativas; `getProducts` duplicado com `orderService`; `getProductById` e `getProductsByCategory` são código morto.
  - **[BAIXO] Robustez (`L27, L39, L106`):** Sem `data ?? []`.
  - **Correção:** Alinhar `ProductWithCost` à view real, restringir mutações a Admin/Gerente via RPC/RLS com audit log, validar `price >= 0` e consolidar leitura.

#### 26. `f:\sorveteria\services\reportService.ts` (214 linhas)
- **Propósito:** Resumo do dashboard, top produtos, quebra de pagamentos e pedidos recentes.
- **Achados:**
  - **[CRÍTICO] Pedidos Cancelados Incluídos em Todos os 4 Relatórios (`L48-60, L96-103, L140-142, L185-197`):** Nenhuma consulta exclui `status = 'Cancelled'`, inflando receita diária, mensal, ticket médio, top produtos e pagamentos.
  - **[CRÍTICO] Troco Não Descontado em `getPaymentBreakdown` (`L140-163`):** Soma `amount` sem subtrair `change_amount`, inflando dinheiro e distorcendo percentuais.
  - **[CRÍTICO] Truncamento Silencioso de 1.000 Linhas e URL Overflow (`L48-76, L96-103, L140-142`):** Varre tabelas inteiras no cliente sem filtro de data nem paginação (`getTopSellingProducts`, `getPaymentBreakdown`), truncando após 1.000 linhas e arriscando HTTP 414 no `.in('order_id', todayIds)`.
  - **[ALTO] Erros Engolidos (`L53, L61, L68-71, L105-108, L144-147, L199-202`):** Falha de banco retorna `0` / `[]` (query de `order_items` na `L68` sequer desestrutura `error`).
  - **[ALTO] Coerção `|| 1` e Produtos Excluídos (`L74, L113-115, L133, L211`):** `0 || 1` vira `1`; `product_id = null` agrupa todos os deletados; itens por peso somam `quantity = 1`.
  - **[MÉDIO] Timezone, Ponto Flutuante e Enum (`L40-45, L79-88, L112, L165-171, L204`):** Datas calculadas no fuso do browser, somas em float JS, `'OUTRO'` não mapeado e `any`.
  - **Correção:** Criar RPCs PostgreSQL agregadas com filtro `status <> 'Cancelled'`, `SUM(amount - COALESCE(change_amount, 0))`, intervalo de período no timezone da loja e propagação de erros.

#### 27. `f:\sorveteria\services\settingsService.ts` (115 linhas)
- **Propósito:** Leitura e gravação de configurações na tabela `settings`.
- **Achados:**
  - **[ALTO] Atualização Parcial Sem Transação (`L91-115`):** `updateSettings` faz `Promise.all` de updates individuais; falha parcial deixa estado inconsistente e chaves inexistentes retornam sucesso com 0 linhas afetadas.
  - **[ALTO] Serialização Quebrada (`L69-105`):** `typeof null === 'object'` grava string `"null"`; `undefined` vira `"undefined"`; `NaN` vira `"NaN"`; sem validação de tipo nem RBAC/auditoria.
  - **[MÉDIO] Parsing e Prototype Pollution (`L17-35, L50-64`):** `parseFloat` pode produzir `NaN`; `settingsObj[setting.key] = value` sem guarda contra `__proto__`/`constructor`.
  - **[MÉDIO] Código Morto (`L1-115`):** Nenhum arquivo importa `settingsService.ts`.
  - **[BAIXO] Type Safety (`L17, L69, L91`):** Uso de `any`.
  - **Correção:** Criar RPC transacional com validação de schema por chave, RBAC de Admin e auditoria (ou remover se não integrado).

#### 28. `f:\sorveteria\services\tubService.ts` (160 linhas)
- **Propósito:** Ciclo de cubas no balcão e chamada da RPC `reconcile_tub`.
- **Achados:**
  - **[CRÍTICO] Violação de `tubs_status_check` (`L50, L68, L95`):** Grava `'in_use'` e `'empty'` em minúsculas enquanto o `CHECK` do banco exige `'IN_USE'` e `'EMPTY'`.
  - **[ALTO] `getActiveTubs` Não Filtra Status Ativo (`L13-23`):** Traz todo o histórico de cubas, incluindo vazias e inativas.
  - **[ALTO] Falta de Validação (`L38-137`):** Aceita `capacityKg <= 0`, `currentWeightKg < 0`, `NaN` e IDs vazios.
  - **[ALTO] Governança & RLS (`L67-109`):** `closeTub` zera peso sem lançar perda em `stock_losses` nem `audit_logs`; além disso `supabase_sprint1_security_and_schema.sql` só define policy `SELECT` em `tubs` (bloqueando escrita direta em deploy limpo).
  - **[MÉDIO] Drift de Tipos & Código Morto (`L38, L67, L123, L142-159`):** `reconcile_tub` e `tub_reconciliations` faltam em `database.types.ts`; `getReconciliations` engole erro; `registerTub`/`updateTubWeight`/`getReconciliations` não são usados.
  - **[BAIXO] Qualidade (`L29-32, L74, L97`):** `...t` vaza `products`; `updated_at` gerado no cliente.
  - **Correção:** Padronizar status `'IN_USE'`/`'EMPTY'`, filtrar `getActiveTubs`, validar números e encerrar cubas via `reconcile_tub`.

#### 29. `f:\sorveteria\services\printer\ReceiptPrinterAdapter.ts` (203 linhas)
- **Propósito:** Impressão de comprovante térmico 58mm/80mm via `<iframe>` oculto.
- **Achados:**
  - **[CRÍTICO] Stored/Reflected XSS em `iframe` Same-Origin (`L45-60, L95-165`):** `frameDoc.write(receiptHtml)` injeta sem escape `storeName`, `storeAddress`, `orderNumber`, `operatorName`, `terminalCode`, `item.name`, `item.flavors` e `p.method` em iframe sem `sandbox`, expondo `window.parent.localStorage` (com `pin_code` e sessão).
  - **[ALTO] Ciclo de Vida & DOM Leak (`L53-83`):** Se `!frameDoc`, não remove o iframe do DOM; timeout fixo `300ms + 1000ms` pode remover o iframe antes da impressão concluir ou lançar `NotFoundError`; retorna `true` antes do `setTimeout` executar `print()`.
  - **[MÉDIO] Auditoria Incompleta (`L70-77`):** `RECEIPT_REPRINT` não registra `employeeId` e envia `orderNumber` em `entity_id` em vez de `orderId`.
  - **[MÉDIO] Contrato & Formatação (`L6, L17, L22-23, L93, L101, L110, L175-185`):** Campos `storeCnpj`, `containerName`, `toppings` e `notes` declarados (e enviados pelo Checkout) nunca são impressos; `R$/kg` usa ponto decimal; `.toFixed(2)` sem guarda contra `undefined`.
  - **[BAIXO] Robustez (`L163`):** `createdAt` inválido imprime `"Invalid Date"`.
  - **Correção:** Implementar `escapeHtml` em todos os campos, usar `srcdoc`/`sandbox`/DOM API, usar evento `afterprint` para cleanup, incluir `employeeId`/`orderId` e renderizar campos omitidos.

#### 30. `f:\sorveteria\services\scale\index.ts` (48 linhas)
- **Propósito:** Singleton `ScaleManager` alternando entre `ManualScaleAdapter` e `WebSerialScaleAdapter`.
- **Achados:**
  - **[ALTO] Vazamento de Porta Serial (`L32-35`):** `useManual()` troca `activeAdapter` sem chamar `serialAdapter.disconnect()`, mantendo a porta COM travada e loop de leitura ativo.
  - **[MÉDIO] Falta de Notificação de Troca de Adapter (`L12, L28-45`):** UI inscrita no `manualAdapter` nunca é migrada para o `serialAdapter` quando `useSerial()` é chamado.
  - **[MÉDIO] Reconexão Duplicada e Erro Oculto (`L37-45`):** `useSerial()` reabre `requestPort()` mesmo já conectado e silencia motivo da falha.
  - **Correção:** Desconectar serial ao voltar para manual, expor assinatura unificada no `ScaleManager` e não reabrir porta já conectada.

#### 31. `f:\sorveteria\services\scale\ManualScaleAdapter.ts` (75 linhas)
- **Propósito:** Adaptador de peso manual (0–30 kg).
- **Achados:**
  - **[MÉDIO] Validação (`L16-19, L33-40`):** `isNaN(Infinity)` é `false`, convertendo `Infinity` silenciosamente para `30 kg`; `setManualWeight` funciona mesmo se `status === 'disconnected'`.
  - **[MÉDIO] Vazamento de Peso Entre Vendas (`L8, L53-59`):** Peso anterior persiste no singleton e é reemitido ao próximo cliente sem método `reset()`.
  - **[BAIXO] Robustez (`L21-27, L53-64`):** Callback inicial fora de `try/catch`, listeners em `Array` (permite duplicados) e `raw` inconsistente em `readWeight()`.
  - **Correção:** Usar `Number.isFinite`, adicionar `reset()`, usar `Set` e proteger callback em `try/catch`.

#### 32. `f:\sorveteria\services\scale\ScaleAdapter.ts` (18 linhas)
- **Propósito:** Contrato TypeScript para balanças.
- **Achados:**
  - **[BAIXO] Contrato (`L1-18`):** `unit: 'kg' | 'g'` é ambíguo junto a `weightKg`; falta `onStatusChange?` para notificar desconexões USB físicas ou erros de leitura.
  - **Correção:** Restringir `unit: 'kg'` e adicionar `onStatusChange`.

#### 33. `f:\sorveteria\services\scale\WebSerialScaleAdapter.ts` (166 linhas)
- **Propósito:** Leitura contínua via Web Serial API (Toledo/Filizola/Urano).
- **Achados:**
  - **[ALTO] Vazamento de Porta na Reconexão/Erro (`L27-55`):** `connect()` não fecha porta anterior antes de chamar `requestPort()`, e se `port.open()` falhar após `requestPort()`, `this.port` fica preso sem cleanup.
  - **[ALTO] Race Condition no `disconnect()` (`L57-73, L96-118`):** Chama `reader.cancel()` e imediatamente `port.close()` **antes** de o loop `startContinuousReading` executar `this.reader.releaseLock()` (`L117`) — `port.close()` lança `InvalidStateError` porque a stream ainda está travada, deixando a porta COM presa no SO! Além disso, `L72` limpa `this.listeners = []` quebrando re-inscrições sem recriar assinatura.
  - **[MÉDIO] Parsing e Stream (`L92-113, L132-155`):**
    - `new TextDecoder().decode(value)` sem `{ stream: true }`; `buffer` cresce ilimitadamente se não houver delimitador (DoS de memória); processa apenas o penúltimo frame descartando frames intermediários se chegarem em rajada.
    - `parseFrame` faz `frame.replace(/[^0-9.]/g, '')` removendo sinal negativo (`"-0.150"` vira `+0.150 kg` positivo!).
    - Hardcode `isStable: true` (`L148`) mesmo quando a balança sinaliza peso instável ou sobrecarga/tara negativa.
    - Se `this.port.readable` for desconectada fisicamente, `status = 'error'` (`L122`) nunca notifica a UI nem libera `this.port`.
  - **Correção:** Fechar porta prévia em `connect()`, aguardar encerramento do loop de leitura (`readingPromise`) antes de `port.close()`, limitar tamanho do `buffer`, preservar sinal negativo e flag de estabilidade no protocolo da balança, e emitir mudança de status.

---

### 3.5 Serviços — Produção, Estoque, Receitas e Formulação (6 arquivos)

#### 34. `f:\sorveteria\services\formulationEngine.ts` (541 linhas)
- **Propósito:** Motor de cálculo físico-químico (gordura, ESDL, açúcares, sólidos, água, POD, PAC), fechamento automático e diagnóstico.
- **Achados:**
  - **[CRÍTICO] Custo Ignora `ingredientUnit` e Densidade (`L184-194`):** Divide itens em `g`/`ml` por 1000 assumindo que `costPerUnit` está sempre em R$/kg ou R$/L. Ingredientes cadastrados em `g`/`ml` ficam subestimados em **1000x**, e líquidos densos dosados em `kg`/`g` ignoram conversão por densidade.
  - **[CRÍTICO] Propagação Silenciosa de `NaN` e `Infinity` (`L36-64, L169-181`):** `NaN < 0`, `NaN <= 0`, `Infinity < 0` são `false`. Qualquer entrada `NaN`/`Infinity` passa pelos guardas e corrompe todas as métricas mantendo `hasDataError = false` e `isCalculationComplete = true`.
  - **[CRÍTICO] PAC da Lactose Errado e Heurística `> 5` Destrutiva (`L228-232, L263-269`):** Usa `prof.pac_factor` (fator do ingrediente composto) para multiplicar `lactoseG` em vez do fator físico-químico fixo da lactose (`1.00`); a divisão automática por 100 quando `> 5` corrompe **Sal/NaCl (PAC 5,85 → 0,0585)**, **Álcool (PAC 7,40 → 0,074)** e **Edulcorantes intensos (POD 200–600 → 100x menor)**.
  - **[ALTO] Validação e Fallback `|| 1.00` de POD/PAC (`L235-240, L258, L266`):** A condição de erro exige `sucroseG === 0 && lactoseG === 0` (ignorando ingredientes compostos) e `podFactor || 1.00` transforma `podFactor = 0` (ex.: maltodextrina/fibras) em `1.00` (100% doce).
  - **[ALTO] `calculateClosingIngredient` Ignora `extractTechnicalProfile` (`L350-404`):** Acessa `closingItem.profile?.density_g_ml` direto, falhando se PostgREST retornar array; aceita `unit === 'un'` gerando milhares de unidades; não valida `targetWeightG <= 0` nem `remainingGrams === 0`.
  - **[ALTO] `convertGramsToUnit` Sem Guardas (`L79-104`):** Não valida finitude/não-negatividade, não possui `default` e converte gramas para `'un'` via `Math.round(grams)`.
  - **[MÉDIO] Balanço de Massa, Diagnóstico Falso e Embalagens (`L142-144, L203-225, L454-492`):** Não valida faixa `[0, 100]` nem `water_pct + total_solids_pct ≈ 100%`; `diagnoseRecipe` exibe `OPTIMAL` mesmo com `hasDataError = true`; `is_mix_ingredient === false` é excluído também de `costTotal`.
  - **[BAIXO] Sanitização em Helpers (`L510-541`):** `calculatePricingMetrics` e `formatPtBrStock` não tratam `NaN`/`Infinity`.
  - **Correção:** Incluir `ingredientUnit`, usar `Number.isFinite` em toda entrada, fixar `LACTOSE_PAC_FACTOR = 1.00`, remover heurística `> 5`, usar `??` em fatores, aplicar `extractTechnicalProfile` no fechamento, forçar `PENDING` no diagnóstico se `hasDataError`, e separar custo de embalagem.

#### 35. `f:\sorveteria\services\ingredientService.ts` (120 linhas)
- **Propósito:** CRUD de ingredientes e atualização direta de estoque.
- **Achados:**
  - **[ALTO] `updateIngredientStock` Inseguro (`L107-120`):** Sobrescreve `current_stock` diretamente sem `inventory_movements`, sem validar `>= 0`/`isFinite`, vulnerável a lost update.
  - **[ALTO] Mudança de Unidade Corrompe Estoque/Custo (`L46-68`):** `createIngredient`/`updateIngredient` não validam valores negativos e permitem alterar `unit` (ex.: `kg` → `g`) sem converter `current_stock`, `cost_per_unit` ou `recipe_items`.
  - **[MÉDIO] Integridade e Tipos (`L8-43, L71-81`):** `deleteIngredient` não checa uso em `recipe_items` ativos; `getIngredients` retorna objetos aninhados `ingredient_categories`/`suppliers` sem mapear `category_name`/`supplier_name`.
  - **[BAIXO] Paginação (`L14-27, L84-94`):** Queries `SELECT *` sem limite.
  - **Correção:** Migrar ajustes de estoque para RPC auditada, bloquear/converter mudança de `unit`, validar receitas antes de inativar e mapear campos de categoria/fornecedor.

#### 36. `f:\sorveteria\services\ingredientTechnicalService.ts` (136 linhas)
- **Propósito:** Leitura e upsert de perfis físico-químicos (`ingredient_technical_profiles`).
- **Achados:**
  - **[CRÍTICO] Coerção Silenciosa `density_g_ml = 1.0` (`L30, L62, L81`):** Substitui `null`/`0`/`undefined` por `1.0` na leitura e escrita, neutralizando a trava de segurança de densidade do `formulationEngine` e gerando erros de até 40% em líquidos densos.
  - **[ALTO] Perda de Campos e Sobrescrita em Upsert Parcial (`L69-101`):** Omite `effective_pac_mode`, `manufacturer`, `brand_product_name`, `validated_by`, `validated_at` e zera quaisquer campos omitidos usando `?? 0` / `'ESTIMATED'`.
  - **[ALTO] Ausência de Validação Físico-Química (`L69-94`):** Aceita percentuais negativos, `> 100`, `NaN`, e soma `water + solids > 100`.
  - **[MÉDIO] Erros Silenciados e Waterfall (`L14-17, L44-47, L106-135`):** Retorna `[]`/`null` em erro; `getIngredientsWithProfiles` faz 2 queries sequenciais trazendo perfis inclusive de inativos.
  - **[BAIXO] Normalização (`L100`):** `saveProfile` retorna `data as any` sem normalizar números.
  - **Correção:** Preservar `null` em `density_g_ml`, incluir todos os campos do contrato, validar faixas `[0, 100]` e propagar erros.

#### 37. `f:\sorveteria\services\inventoryService.ts` (179 linhas)
- **Propósito:** Estatísticas, alertas de estoque baixo e registro de movimentações.
- **Achados:**
  - **[CRÍTICO] Violação de `CHECK constraint` (`L91, L116, L139-143`):** Envia `'LOSS'` e `'ADJUST'` enquanto o banco exige `'IN' | 'OUT' | 'ADJUSTMENT'`.
  - **[CRÍTICO] Ausência de Conversão de Unidades (`L89-153`):** Não lê `ingredients.unit` e soma/subtrai `quantity` diretamente (500 g viram 500 kg e custo 1000x maior).
  - **[CRÍTICO] Conflito com Trigger + Race Condition + Erro Ignorado (`L98-153`):** `INSERT` dispara `update_stock_on_movement` e depois o serviço sobrescreve `current_stock` com valor lido antes do insert, ignorando `{ error }` do `.update()`.
  - **[ALTO] Falta de Validação, Auditoria e Atomicidade (`L89-154`):** Aceita `quantity <= 0` ou `NaN`, não registra `employee_id`, e executa em 2 queries sem transação.
  - **[MÉDIO] Bug na View e Saldos Negativos (`L44-52, L65-84`):** `getLowStockIngredients` lê `cost_per_unit` inexistente na view (sempre `0`) e retorna `[]` em erro; `getInventoryStats` abate patrimônio com estoques negativos.
  - **Correção:** Substituir `recordMovement` por RPC transacional única (com conversão de unidades, `FOR UPDATE`, `employee_id` e enum alinhado), sem `UPDATE` redundante.

#### 38. `f:\sorveteria\services\productionService.ts` (412 linhas)
- **Propósito:** Ciclo de lotes de produção, geração de cubas e registro de perdas.
- **Achados:**
  - **[CRÍTICO] Baixa Dupla (200%) + Sem Conversão de Unidades + Sem Lock/Status Check (`L304-325` + RPC `complete_production_batch`):** Chama RPC que baixa estoque 2x, multiplica unidades incompatíveis (1000x–2000x), não valida `producedQuantity > 0`/`lossQuantity >= 0` e conclui lotes `CANCELLED`.
  - **[CRÍTICO] Query Quebrada em `createBatch` (`L108, L182-185`):** Seleciona `yield_quantity`, `yield_unit` (inexistentes em `recipes`, a coluna é `yield`) e `fat_tolerance_pct` (ausente nas migrations).
  - **[CRÍTICO] `completeBatchWithTubs` Quebrada e Não-Atômica (`L199-241`):** Executa `INSERT` em `tubs` fora da RPC com `status: 'COLD_STORAGE'` (viola `tubs_status_check`) e **engole o `tubError`**, reportando sucesso sem nenhuma cuba criada!
  - **[ALTO] `createBatch` Vulnerável (`L141-181`):** `isOutOfTolerance = !metrics.isBalanced` ignora desvios de gordura/ESDL/açúcar/POD/PAC; autorização gerencial é só client-side; omite `product_id` no insert; `batch_code` usa `Math.random()`.
  - **[ALTO] `cancelBatch` Sem Trava de Status nem Auditoria (`L330-348`):** Sobrescreve lote `COMPLETED` para `CANCELLED`, ignora `employeeId` e apaga `notes`.
  - **[ALTO] `recordLoss` Não Deduz Estoque/Cuba (`L353-390`):** Só insere histórico em `stock_losses` sem validar `quantity > 0` nem abater saldo.
  - **[MÉDIO] Bug Zero-Falsy e Erros Silenciados (`L62-77, L287-290, L405-408`):** `0` em `produced_quantity`/`loss_quantity` vira `null`; erros retornam `[]`; `yield_unit: 'kg'` hardcoded.
  - **Correção:** Corrigir RPC `complete_production_batch` (única baixa, conversão de unidades, criação atômica de cubas com status `'AVAILABLE'`, `FOR UPDATE`, `SET search_path`), corrigir select de `recipes`, validar desvios via `diagnoseRecipe` no servidor e gravar `product_id`.

#### 39. `f:\sorveteria\services\recipeService.ts` (263 linhas)
- **Propósito:** CRUD de receitas comerciais e fórmulas de fabricação.
- **Achados:**
  - **[CRÍTICO] `updateRecipeItems` Não-Atômico (`L138-161`):** Executa `DELETE` seguido de `INSERT` sem transação. Falha no insert apaga permanentemente todos os ingredientes e zera `total_cost`.
  - **[CRÍTICO] `createManufacturingFormula` Incompatível com Schema e Trigger (`L187-263`):** Envia `actual_mass_g` (ausente nas migrations), envia `yield` decimal para coluna `INTEGER`, trigger `calculate_recipe_item_cost` sobrescreve custos multiplicando `g`/`ml` por R$/kg/L (1000x errado!), `|| null` apaga metas `0%` de sorbets, e `UNIQUE(product_id)` impede coexistência de ficha de fabricação e comercial.
  - **[ALTO] Rollback Frágil e Sem Validação (`L93-122, L213-260`):** Aceita `items = []` e rollback via `delete()` não checa erro.
  - **[MÉDIO] Outros (`L70-90, L164-174`):** `getRecipeByProductId` mascara múltiplas linhas com `PGRST116` e omite perfis técnicos; `deleteRecipe` não checa lotes em produção.
  - **[BAIXO] Ordenação (`L105-108`):** `createRecipe` omite `display_order`.
  - **Correção:** Criar RPC `replace_recipe_items`, migrar `yield` para `NUMERIC(10,3)`, corrigir trigger de custo com conversão de unidades, usar `?? null` e trocar `UNIQUE(product_id)` por índice parcial.

---

### 3.6 Hooks React (4 arquivos)

#### 40. `f:\sorveteria\hooks\useIngredients.ts` (72 linhas)
- **Propósito:** Estado e mutações da lista de ingredientes.
- **Achados:**
  - **[ALTO] Race Condition e Vazamento no Unmount (`L9-25`):** `useEffect` sem `isMounted`/`requestIdRef` nem cancelamento.
  - **[ALTO] Callbacks Sem `useCallback` (`L9, L27, L39, L51, L63-71`):** Recriados a cada render, arriscando loops em efeitos dependentes.
  - **[MÉDIO] Erros & Tipagem (`L5, L16, L27-61`):** `any[]`; `err as Error` inseguro para `PostgrestError`; erro de mutação sobrescreve `error` global da lista; ausência de lock anti-double-submit e flicker de `loading` após cada mutação.
  - **Correção:** Memoizar com `useCallback`, controlar concorrência por `requestIdRef`, separar `mutationError` e tipar estritamente.

#### 41. `f:\sorveteria\hooks\usePOS.ts` (353 linhas)
- **Propósito:** Motor de estado do PDV (catálogo, terminal, caixa, carrinho, cálculo e checkout).
- **Achados:**
  - **[CRÍTICO] Cascata de Queries a Cada Clique de Categoria/Terminal (`L66-110`):** `activeCategoryId`, `activeTerminalId` e `activeCashierId` estão nas dependências de `loadCatalog`, que é disparado pelo `useEffect`. Toda troca de categoria refaz 5+ queries com spinner, dispara `checkActiveSession` 3x no boot e impede selecionar "Todos" (`!activeCategoryId` força `cats[0].id` de volta!).
  - **[CRÍTICO] Race Condition de Duplo Clique + Idempotência Ineficaz (`L274-315`):** `finalizeSale` não verifica `isProcessingSale` (nem `ref` síncrona) e não envia `idempotency_key` fixa por tentativa de checkout.
  - **[CRÍTICO] Precificação Errada, Bug em `+` de Bola e Operador Errado (`L91-93, L172-250, L295-298`):**
    - `activeCashierId` pega `cashiers[0].id` (primeiro funcionário alfabético!) ignorando `useAuth()`.
    - `addScoopItem` (`L183`) calcula `(unitPrice * scoopCount) + containerPrice`, ignorando tabela progressiva e adicional premium.
    - `updateItemQuantity` (`L241`) faz `item.unitPrice * newQty + (item.containerPrice || 0) * newQty` — **descartando `scoopCount`**, fazendo 2 unidades de 3 bolas custarem menos que 1!
    - `addWeightItem` (`L214`) ignora `container.price`.
    - `finalizeSale` (`L295`) envia `session_id: activeSession?.id || null` permitindo vender com caixa fechado.
  - **[ALTO] Concorrência & Resiliência (`L52-63, L139-169`):** `checkActiveSession` silencia erros e não tem guarda contra respostas fora de ordem ao trocar terminal; `tempId` usa `Date.now()` podendo colidir em chamadas no mesmo ms.
  - **[MÉDIO] UX (`L239-240`):** `Math.max(1, item.quantity + delta)` não remove nem avisa no `-` quando `quantity === 1`.
  - **Correção:** Limpar deps de `loadCatalog`, vincular `activeCashierId` ao `useAuth()`, unificar cálculo de bola/peso/recipiente armazenando preço unitário composto, exigir `activeSession` e usar `useRef` + `idempotencyKey`.

#### 42. `f:\sorveteria\hooks\useProducts.ts` (72 linhas)
- **Propósito:** Estado e CRUD de produtos com custo.
- **Achados:**
  - **[ALTO] Sem `useCallback` e Sem Guarda de Unmount/Race Condition (`L9-25, L27-61`):** Mesmos riscos de loop infinito e overwrite fora de ordem.
  - **[ALTO] Erro de Mutação Destrói Tela de Listagem (`L16, L33, L45, L57`):** `addProduct`/`editProduct`/`removeProduct` setam o mesmo `error` de `fetchProducts`, fazendo `Products.tsx` desmontar a página inteira por um erro de formulário.
  - **[MÉDIO] Tipagem e Double-Submit (`L5, L27-61`):** `any[]` e `any` em parâmetros; `err as Error` inseguro; sem `isSubmitting` nem silent refetch.
  - **Correção:** Separar `fetchError` de erro retornado pela mutação `{ success, error }`, usar `useCallback`, `requestIdRef` e tipagem `ProductWithCost`.

#### 43. `f:\sorveteria\hooks\useRecipes.ts` (94 linhas)
- **Propósito:** Estado, filtragem e CRUD de receitas/fórmulas.
- **Achados:**
  - **[ALTO] Desincronização de `initialFilter` Quebra Aba Comercial em `Recipes.tsx` (`L10-32`):** `useState(initialFilter)` ignora alterações posteriores na prop `initialFilter` (quando `Recipes.tsx` muda `activeTab` para `'COMMERCIAL_ASSEMBLY'`, `filter` continua `'MANUFACTURING'` para sempre!).
  - **[ALTO] Callbacks Instáveis & Race Condition (`L16-32, L34-80`):** Sem `useCallback` (o `useEffect` de `[filter]` captura `fetchRecipes` sem listá-lo) e sem cancelamento/requestId em trocas rápidas de aba.
  - **[MÉDIO] Erro Global, Tipagem `any` e Sem Silent Refetch (`L11, L34-80`):** Mutações sobrescrevem `error` da listagem, usam `any` e causam flicker de loading.
  - **Correção:** Sincronizar `setFilter(initialFilter)` em `useEffect` (ou passar o filtro diretamente sem estado duplicado), adicionar `requestIdRef`, `useCallback` e separar erros de mutação.

---

### 3.7 Componentes UI e Modais (14 arquivos)

#### 44. `f:\sorveteria\components\CashRegisterModal.tsx` (554 linhas)
- **Propósito:** Modal de abertura, sangria, suprimento e fechamento de caixa.
- **Achados:**
  - **[ALTO] Parsing Monetário pt-BR Corrompe Valores (`L92-96, L117-121, L149-153`):** `parseFloat(amountInput.replace(',', '.')) || 0` trunca `"1.200,50"` para `1.20`, converte texto inválido em `0`, e aceita sufixos não numéricos.
  - **[ALTO] Double-Submit Durante Timeout de Fechamento (`L98-111, L155-168`):** `setIsProcessing(false)` reabilita os botões enquanto o modal ainda aguarda `setTimeout(1200–1500ms)` sem cleanup no unmount.
  - **[ALTO] UUID Vazio e Movimentação Sem Operador (`L101, L130`):** `employeeId || ''` falha na RPC/Supabase e `addCashMovement` permite `employeeId = null`.
  - **[MÉDIO] Estado Vazado Entre Abas & Erro Silencioso (`L44-82, L213-245, L389`):** `amountInput`, `reasonInput` e `statusMessage` não limpam ao trocar de aba; erro em `loadSummary` renderiza tela vazia (`null`).
  - **[MÉDIO] Quebra de Conferência Cega (`L194-199, L503-510`):** Mostra `expectedCashInDrawer` ao operador antes da contagem física; botão `X` fica ativo durante `isProcessing`.
  - **[BAIXO] UX/A11y (`L11-17, L172, L189, L278`):** `Invalid Date` se `opened_at` for null, 4 imports não usados, falta `role="dialog"`, `aria-modal`, `htmlFor` e `inputMode="decimal"`.
  - **Correção:** Criar parser BRL estrito, guardar timeout em `useRef` mantendo botão travado até fechar, exigir `employeeId`, resetar inputs ao trocar aba, ocultar saldo esperado para perfil `Caixa` e adicionar ARIA.

#### 45. `f:\sorveteria\components\CheckoutModal.tsx` (380 linhas)
- **Propósito:** Modal de pagamento (split payment), cálculo de troco e impressão de cupom.
- **Achados:**
  - **[CRÍTICO] Cálculo Corrompido de `change_amount` & Troco Fantasma (`L57-59, L69-84`):** `change_amount` é congelado na inserção e não é recalculado em `handleRemovePayment` (remover outro pagamento deixa `change_amount` antigo absurdo); Cartão/PIX aceitam valor acima do restante e geram "Troco a Devolver".
  - **[CRÍTICO] Double-Submission Sem Lock Síncrono (`L98-143, L187-197, L228-233, L358-374`):** Depende só da prop assíncrona `isProcessing` e não possui `useRef` lock nem `idempotency_key` fixa por checkout; botões de pagamento rápido e "Lançar" continuam ativos durante o envio.
  - **[ALTO] Disparo de XSS na Impressão + `printReceipt` Sem `await` (`L109-139`):** Repassa campos não sanitizados ao `ReceiptPrinterAdapter` e ignora retorno/erro da `Promise` de impressão.
  - **[ALTO] Fallback `parseFloat(...) || remaining` (`L62-66`):** Digitar `"0"` ou `"abc"` lança o saldo restante inteiro silenciosamente; `"1.200,50"` vira `1.20`.
  - **[ALTO] Imprecisão Float e Venda R$ 0 Sem Pagamento (`L57, L99, L360`):** `totalPaid < totalAmount` sem arredondar pode travar finalização por `0.0000001`.
  - **[ALTO] Estado Residual (`L48-55`):** Não reseta `payments`/`inputAmount`/`errorMessage` quando `isOpen` ou `totalAmount` mudam.
  - **[MÉDIO] Qualidade/A11y (`L22, L146, L159, L220, L251, L271`):** `cartItems?: any[]`, `key={idx}`, sem `Enter` no input e sem ARIA.
  - **Correção:** Recalcular troco sobre todo o array restringindo excedente a dinheiro, usar `useRef` lock + `idempotencyKey` estável, sanitizar impressão com `await`, trabalhar em centavos inteiros e resetar estado ao abrir.

#### 46. `f:\sorveteria\components\CompleteBatchModal.tsx` (251 linhas)
- **Propósito:** Modal de encerramento de lote de produção e geração de cubas.
- **Achados:**
  - **[CRÍTICO] UUID Sentinela Falso (`L65`):** Envia `'00000000-0000-0000-0000-000000000000'` quando `user?.id` estiver ausente.
  - **[ALTO] `productId` Sempre `undefined` Impede Criação de Cubas (`L62, L177-204`):** `productionService.getBatches()` descarta `recipes.product_id` e `createBatch` nunca grava `batch.product_id`; logo `completeBatchWithTubs` pula silenciosamente a criação de cubas.
  - **[ALTO] Validação Numérica Falha (`L42-53, L150, L168, L197`):** `NaN <= 0` é `false`; `tubsCount` aceita decimais (`2.5`) e valores extremos.
  - **[MÉDIO] Estado & Concorrência (`L26-32, L40, L96-101, L222-228`):** Não reseta `notes`/`error` entre lotes; sem guard `if (loading) return;`; `X` e `Cancelar` ativos durante `loading`.
  - **[BAIXO] A11y (`L80, L96, L141-217`):** Sem `role="dialog"`, `aria-modal` e `htmlFor`.
  - **Correção:** Exigir `user?.id` válido, preservar `product_id` da receita e alertar se ausente, validar `Number.isFinite` e `Number.isInteger(tubsCount)`, resetar estados e travar botões em `loading`.

#### 47. `f:\sorveteria\components\Layout.tsx` (24 linhas)
- **Propósito:** Wrapper administrativo com `Sidebar`.
- **Achados:**
  - **[MÉDIO] Responsividade & CSS (`L10, L16-19`):** `overflow-hidden` na raiz quebra `position: sticky` da `Sidebar`; layout sem drawer mobile inutiliza páginas em telas pequenas.
  - **[BAIXO] A11y (`L10-20`):** Falta skip-link para `#main-content`.
  - **Correção:** Usar `overflow-x-clip` e adicionar drawer responsivo para `< md`.

#### 48. `f:\sorveteria\components\ManufacturingFormulaModal.tsx` (640 linhas)
- **Propósito:** Modal de formulação físico-química e criação de fórmulas de fabricação.
- **Achados:**
  - **[ALTO] Fechamento Pré-selecionado Trava Botão "Salvar" (`L72-80, L98-108, L178-182, L431-442, L630`):** Seta `closingIngredientId` mesmo com `items = []`, gerando `closingError` invisível no `<select>` e desabilitando "Salvar".
  - **[ALTO] Estado Não Resetado & Campos Mortos (`L20, L31-56, L206-240`):** Modal permanece montado sem limpar formulário após salvar; `selectedProductId`, `prepTimeMinutes` e `notes` não têm inputs no JSX (deixando `productId = null`, o que impede geração de cubas na produção!).
  - **[ALTO] Divergência de Custo de Unidade (`L225-231, L482-485`):** Divide `g`/`ml` por 1000 ignorando `ingredient.unit`, divergindo de `RecipeModal` e `Inventory`.
  - **[ALTO] Validação e Silenciamento de Erro (`L145-149, L186-200, L236-241, L320, L512`):** `NaN` passa em `Math.max(0, NaN)`; permite salvar fórmulas com `hasDataError` ou `targetWeightG <= 0`; silencia quando `onSaveFormula` retorna `false`.
  - **[MÉDIO] Performance & UX (`L6, L13, L48, L59-86, L152-182, L455, L578-583`):** `calculateClosingIngredient` chamado 2x; erro de carga silencioso; `loadingIngredients` não usado; tabela sem `overflow-x-auto`; status `PENDING` sem estilo dedicado; 2 imports mortos.
  - **[BAIXO] A11y (`L249, L266, L537`):** Falta de `role="dialog"`, `aria-modal`, `htmlFor`.
  - **Correção:** Vincular `closingIngredientId` apenas se presente em `items`, resetar estado em `useEffect`, adicionar inputs de produto/tempo/notas, unificar cálculo de custo, validar `Number.isFinite` + `!hasDataError` e exibir erro em `!success`.

#### 49. `f:\sorveteria\components\NewBatchModal.tsx` (607 linhas)
- **Propósito:** Abertura de lote de produção com verificação de metas, estoque e autorização gerencial de desvios.
- **Achados:**
  - **[CRÍTICO] Validação de PIN Gerencial Client-Side Sem Rate Limit e Sem Lock (`L170-197`):** Consulta `employees.pin_code` em texto puro no cliente; sem limite de tentativas nem log de falhas; `setLoading(true)` só ocorre **após** a query de PIN, permitindo cliques duplicados.
  - **[ALTO] 9 Colunas de Metas/Tolerâncias Nunca Carregadas + Falsy Zero (`L88-93`):** `getRecipesForProduction` não busca `target_msnf_pct`, `target_sugar_pct`, `target_total_solids_pct` nem `*_tolerance*`, e checagem truthy apaga metas `0%` (sorbets).
  - **[ALTO] Comparação de Estoque Mistura Unidades (`L121-133, L542, L549, L553`):** Compara `item.quantity` (unidade da receita, ex.: `g`) direto com `current_stock` (unidade do estoque, ex.: `kg`) e exibe `current_stock` com `item.unit` errado.
  - **[ALTO] Erro no Audit Log Induz Lote Duplicado (`L208-244`):** Falha em `auditService.logSecurityEvent` após `createBatch` mantém modal aberto exibindo erro, levando operador a criar o mesmo lote novamente.
  - **[MÉDIO] Estado, Validação e Paleta (`L28-43, L143, L268, L331, L400, L580`):** `NaN` burla `plannedQuantity <= 0`; estados de desvio/PIN não limpam ao reabrir; botões ativos durante `loading`; uso de classe roxa.
  - **[BAIXO] A11y (`L251, L268, L287-574`):** Falta de atributos ARIA e `htmlFor`.
  - **Correção:** Mover validação de PIN e criação/auditoria do lote para RPC `SECURITY DEFINER`, carregar todas as metas/tolerâncias usando `!= null`, converter unidades de estoque para exibição/checagem e travar `loading` antes de qualquer await.

#### 50. `f:\sorveteria\components\POSLayout.tsx` (163 linhas)
- **Propósito:** Casca do PDV kiosk com relógio, tela cheia e status de caixa.
- **Achados:**
  - **[ALTO] Identidade Hardcoded & Saída Quebrada para `Caixa` (`L14-16, L55-61, L131-150`):** Exibe `"Operador Padrão"` e `"CAIXA-01"` sem consultar `useAuth()`; botões de saída apontam fixamente para `/dashboard` (jogando perfil `Caixa` em "Acesso Restrito" sem botão de logout ou troca de usuário).
  - **[MÉDIO] Tela Cheia Dessincronizada (`L20, L27-35`):** `ESC` do navegador sai do fullscreen deixando `isFullscreen === true` por falta de listener `fullscreenchange`.
  - **[MÉDIO] Re-render Global por Segundo (`L19, L22-25, L155-157`):** `setInterval(1000)` no layout pai re-renderiza todo o PDV a cada segundo.
  - **[MÉDIO] UX (`L50, L107, L133`):** `select-none` global no wrapper; avatar quebra se nome vazio.
  - **[BAIXO] A11y (`L55, L95`):** Falta `aria-label` nos botões de ícone.
  - **Correção:** Integrar `useAuth()`, oferecer "Trocar Operador" e "Sair" ao `Caixa`, isolar `<POSClock />` e sincronizar `fullscreenchange`.

#### 51. `f:\sorveteria\components\ProtectedRoute.tsx` (86 linhas)
- **Propósito:** Guarda de rota por autenticação e papel.
- **Achados:**
  - **[CRÍTICO] Auth/RBAC 100% Client-Side (`L12, L28-32`):** Confia em JSON manipulável do `localStorage` sem validar JWT nem status ativo no servidor.
  - **[ALTO] Vazamento de Roles & Falta de Log (`L44-46`):** Mensagem de bloqueio lista `{allowedRoles.join(', ')}` e não registra tentativas de acesso não autorizado.
  - **[ALTO] Loop Infinito por Case-Sensitivity (`L67-72`):** Botão "Voltar para Área Permitida" compara `user.role === 'Caixa'` / `'Produção'` com igualdade estrita, mandando variações/outros cargos para `/dashboard` em loop.
  - **[MÉDIO] Estabilidade (`L50, L76-78`):** `user.name.charAt(0)` sem optional chaining; `showSwitchModal` não reseta ao trocar usuário.
  - **Correção:** Validar sessão real no servidor, ocultar lista de roles autorizadas, registrar `UNAUTHORIZED_ROUTE_ACCESS` e normalizar redirecionamento via helper de rota padrão.

#### 52. `f:\sorveteria\components\RecipeModal.tsx` (292 linhas)
- **Propósito:** Modal de ficha comercial / montagem.
- **Achados:**
  - **[ALTO] Travamento em Erro & Sem Feedback (`L75-112, L165, L177`):** `handleSave` sem `try/finally` trava em `"Salvando..."` se `onSave` lançar erro; silencia `success === false`; aceita `prepTime = 0` e `recipeYield` negativo.
  - **[ALTO] Estado Obsoleto (`L32-39, L104-111`):** Não limpa formulário ao abrir nova receita após editar/cancelar.
  - **[ALTO] Duplicidade & `NaN` (`L45-67, L54, L73, L94-98`):** Permite ingredientes repetidos, `quantity * cost_per_unit` gera `NaN` se `cost_per_unit` for null e diverge do cálculo por unidade de `ManufacturingFormulaModal`.
  - **[MÉDIO] UX/Performance (`L21-22, L47, L77, L82, L125-130, L238`):** Usa `window.alert()`, hooks buscam dados com modal fechado, `X` ativo durante `saving`, `key={index}`.
  - **[BAIXO] A11y (`L117, L125, L209, L256`):** Falta `<form>`, ARIA e `htmlFor`.
  - **Correção:** Envolver em `try/finally`, resetar estado quando `!initialData`, evitar duplicidade/NaN, substituir `alert()` por erro inline e unificar custo.

#### 53. `f:\sorveteria\components\ReconcileTubModal.tsx` (189 linhas)
- **Propósito:** Modal de reconciliação física de cubas contra peso estimado.
- **Achados:**
  - **[CRÍTICO] UUIDs Sentinela Falsos (`L43-49`):** Recebe `undefined` de `Inventory.tsx` e envia `'00000000-0000-0000-0000-000000000000'` para `employeeId` e `terminalId`.
  - **[ALTO] Vazamento de Estado Entre Cubas (`L22-27`):** Não reseta `physicalWeight`, `reason` e `error` quando `tub?.id` ou `isOpen` muda (induz gravar peso da cuba anterior!).
  - **[ALTO] `parseFloat(...) || 0` Zera Cuba com Texto Inválido (`L30, L35-38`):** Digitar texto inválido vira `0` antes do `isNaN(physical)`, zerando a cuba e gerando perda total falsa em `stock_losses`.
  - **[MÉDIO] UX & Contraste (`L31-33, L79-84, L111-116, L152-173`):** Alerta de perda total exibido com input vazio; `X`/`Cancelar` ativos no submit; botão primário com baixo contraste (`text-white` sobre `bg-primary`).
  - **[BAIXO] A11y (`L61, L79, L121-149`):** Sem ARIA, `htmlFor` e `inputMode="decimal"`.
  - **Correção:** Ler `useAuth()` e validar UUIDs reais, resetar estado por `tub?.id`, remover `|| 0` usando parser decimal estrito e confirmar zeragem explícita.

#### 54. `f:\sorveteria\components\ScoopSelectionModal.tsx` (270 linhas)
- **Propósito:** Seleção de recipiente e bolas no PDV.
- **Achados:**
  - **[CRÍTICO] Divergência de Preço Modal × Carrinho (`L61-69, L86, L217`):** Calcula tabela progressiva hardcoded (`{1:7, 2:12, 3:16}`) + `premium_surcharge`, mas `usePOS.addScoopItem` ignora ambos (além de a badge exibir `|| 2` enquanto o cálculo usa `|| 0`).
  - **[ALTO] Container Dessincronizado & Falha Silenciosa (`L22-28, L51-59, L258`):** `selectedContainer` não atualiza se `availableContainers` carregar depois ou estiver vazio (clicar confirmar não faz nada).
  - **[MÉDIO] UX (`L32-40, L54, L62, L160`):** Mostra `R$ 7,00` com 0 bolas selecionadas; usa `alert()`; identifica sabores por `name` em vez de `id`.
  - **[BAIXO] Código Morto & A11y (`L3, L72, L90, L172, L228`):** `Plus`/`Minus` sem uso; falta ARIA.
  - **Correção:** Compartilhar função única de preço baseada em `pricing_rules`, identificar sabores por `id`, sincronizar container/reset via `useEffect` e substituir `alert()`.

#### 55. `f:\sorveteria\components\Sidebar.tsx` (141 linhas)
- **Propósito:** Navegação lateral administrativa.
- **Achados:**
  - **[ALTO] RBAC Visual Dependentes de `localStorage` e Bypass de `Gerente` (`L18-36, L115`):** Reflete `hasRole` permissivo para `Gerente` e dados não verificados no servidor.
  - **[MÉDIO] Asset Externo Volátil (`L48-54`):** Logo carregado de `lh3.googleusercontent.com/aida-public/...`.
  - **[MÉDIO] Layout & CSS (`L44, L100, L116-122`):** Sem suporte mobile; classe inválida `py-0.2`; `<NavLink to="/settings">` sem estilo `isActive`.
  - **[BAIXO] A11y (`L48, L66, L106`):** Faltam `aria-label` e `role="img"`.
  - **Correção:** Hospedar logo localmente, adicionar responsividade, corrigir `py-0.5` e aplicar RBAC real.

#### 56. `f:\sorveteria\components\SwitchUserModal.tsx` (167 linhas)
- **Propósito:** Troca rápida de operador por PIN.
- **Achados:**
  - **[CRÍTICO] Validação PIN Client-Side em Texto Puro (`L44`):** Chama `loginWithPin`, sem rate limit/auditoria de falhas, persistindo `pin_code` no `localStorage`.
  - **[ALTO] Limite de 6 Dígitos vs 4 Indicadores (`L18, L88-97`):** Aceita até 6 dígitos no estado, mas só exibe 4 bolinhas.
  - **[ALTO] Sem Teclado Físico e Sem Trava em `loading` (`L34-58, L70-75, L108-143`):** Ignora `keydown` físico; botões numéricos e `X` continuam ativos durante `loading`; falta guard `if (loading) return;`.
  - **[MÉDIO] Estado (`L11-15, L71`):** `pin` e `error` não limpam ao fechar pelo `X`.
  - **[BAIXO] A11y (`L61, L70, L100, L136`):** Sem `role="dialog"`, `aria-modal`, `aria-live`.
  - **Correção:** Autenticar via RPC com rate limit, alinhar slots do PIN ao limite real, adicionar `keydown` físico e limpar estado ao fechar.

#### 57. `f:\sorveteria\components\WeightSelectionModal.tsx` (382 linhas)
- **Propósito:** Pesagem por quilo com desconto de tara (manual ou balança serial).
- **Achados:**
  - **[CRÍTICO] Balança Serial Inoperante (`L35, L45-57, L102-122`):** `useEffect` depende apenas de `[isOpen]`; ao conectar a balança serial (`isSerialConnected = true`), o listener continua preso ao `ManualScaleAdapter` e o teclado manual é bloqueado, travando a tela em `0.000 kg`. Além disso, `isSerialConnected` sempre inicia `false` mesmo se a porta já estiver conectada.
  - **[ALTO] Preço do Recipiente Ignorado no Subtotal (`L66-67, L227-229`):** Exibe `+R$ {c.price}` no card do recipiente, mas `calculatedSubtotal` soma apenas `netWeightKg * pricePerKg`.
  - **[ALTO] Peso Residual Entre Vendas + `errorMsg` Persistente (`L30-42, L49-52, L70, L94, L215`):** `ManualScaleAdapter` re-emite o peso do cliente anterior ao abrir o modal; `errorMsg` nunca limpa ao alterar peso/recipiente.
  - **[ALTO] `disconnect()` Sem `try/catch` (`L102-107`):** Desconectar serial fica fora de tratamento de erro e sem loading lock.
  - **[MÉDIO] UX (`L81-90`):** Limite de 30 kg corta 5º dígito sem aviso; sem suporte a teclado físico.
  - **[BAIXO] Código Morto & A11y (`L1, L11-12, L143, L176, L330, L338`):** `useMemo`, `Package`, `Layers` não usados; falta ARIA e `htmlFor`.
  - **Correção:** Incluir `isSerialConnected` nas deps do `useEffect` e inicializar pelo estado do `scaleManager`, zerar `ManualScaleAdapter` ao abrir em modo manual, somar `container.price`, proteger `disconnect()` em `try/catch/finally` e limpar `errorMsg`.

---

### 3.8 Páginas da Aplicação (13 arquivos)

#### 58. `f:\sorveteria\pages\Login.tsx` (337 linhas)
- **Propósito:** Tela de entrada por PIN ou Email/Senha.
- **Achados:**
  - **[CRÍTICO] Credenciais/PINs de Produção Expostos na UI (`L92-95, L289-331`):** Renderiza botões de atalho visíveis em produção revelando PIN de Caixa (`1234`), Fábrica (`5678`) e Administrador (`9999`).
  - **[ALTO] Ausência de Rate Limiting / Lockout (`L48-90`):** Brute-force trivial contra PIN de 4 dígitos.
  - **[MÉDIO] Limite 6 Dígitos vs 4 Bolinhas (`L31-36, L162-173`):** Mesma inconsistência visual do `SwitchUserModal`.
  - **[MÉDIO] Redirecionamento `location.state.from` Sem Validação (`L18-29`):** Cast `as any` e pode enviar usuário recém-logado para rota proibida ao perfil.
  - **[MÉDIO] Teclado Virtual Ativo em `loading`, Sem Teclado Físico & A11y (`L159-268`):** Faltam `disabled={loading}`, listener `keydown`, `aria-label` e `autoComplete`.
  - **[BAIXO] Asset Externo & `any` (`L20, L63, L85, L104-107`):** Logo em URL `aida-public` e `catch (err: any)`.
  - **Correção:** Remover bloco demo em produção, implementar lockout server-side, validar `from` contra permissões do usuário e adicionar suporte a teclado físico.

#### 59. `f:\sorveteria\pages\Dashboard.tsx` (323 linhas)
- **Propósito:** Painel gerencial com KPIs, ranking de produtos, pagamentos e últimos pedidos.
- **Achados:**
  - **[ALTO] Falha Silenciosa Exibe `R$ 0,00` Como "Tempo Real" (`L39-58, L108-116`):** Sem estado de erro visual; erro no Supabase mostra faturamento zerado com selo verde de tempo real.
  - **[ALTO] Métricas Inconsistentes, Cancelados Incluídos e Full Scans (`L60-62, L75, L114, L191, L223-250, L269, L277-297`):** Afirma "tempo real" mas só carrega no mount; Top Produtos e Pagamentos varrem todo o histórico sem filtro de data/status (e incluem cancelados); tabela mostra só hora (`toLocaleTimeString`) omitindo a data mesmo trazendo pedidos de dias anteriores.
  - **[MÉDIO] Concorrência (`L39-62, L80-86`):** Botão Atualizar sem `disabled={isLoading}` e sem cancelamento de requests fora de ordem.
  - **[BAIXO] Código Morto & Cor (`L18-22, L31, L159`):** 5 imports não usados, `totalProductsSold` buscado no banco sem exibição e uso de roxo em `L159`.
  - **Correção:** Exibir erro/skeleton explícitos, usar RPCs filtrando `status <> 'Cancelled'` e período consistente, mostrar data+hora nos pedidos recentes e limpar código morto.

#### 60. `f:\sorveteria\pages\NewOrder.tsx` (457 linhas)
- **Propósito:** Frente de caixa / PDV touchscreen.
- **Achados:**
  - **[CRÍTICO] Permite Vender com Caixa Fechado (`L71-75, L115-118, L386-393, L428-440`):** Botão Finalizar e atalho `F4` abrem o checkout mesmo com `activeSession === null`.
  - **[CRÍTICO] Operador e Terminal Hardcoded (`L50-52, L115-118, L428-452`):** Não usa `useAuth()`, não passa `operatorName`/`terminalCode` para `POSLayout`, e fixa `terminalCode="CAIXA-01"` / `operatorName="Operador PDV"` no `CheckoutModal` (enquanto `usePOS` grava todas as vendas no 1º funcionário alfabético!).
  - **[CRÍTICO] Precificação Divergente & Bug do `+` em Bolas (`L329-357, L408-410, L429-439`):** Reflete os bugs de `usePOS` (`addScoopItem` e `updateItemQuantity`) e passa `total` calculado localmente para o cupom em vez de usar `result.total` da RPC.
  - **[ALTO] Botão "Todos" Quebrado + Storm de 6 Queries por Categoria (`L157-180`):** Clicar em `"Todos"` (`null`) dispara `loadCatalog`, que força `cats[0].id` de volta e refaz todas as queries do catálogo com spinner.
  - **[ALTO] Atalhos de Teclado Sem Guardas (`L66-86`):** `F2` limpa carrinho inteiro sem confirmação; `Escape` fecha `CheckoutModal` mesmo com `isProcessingSale === true`; `F4` abre sobre outros modais.
  - **[MÉDIO] Timer & Unsafe Access (`L105-112`):** `setTimeout` sem cleanup; `result.total.toFixed(2)` pode lançar exceção **após** gravar a venda se vier string/null; `payments: any`.
  - **[MÉDIO] UX & Dead Code (`L3, L21, L23, L54, L146-152, L209-212, L331-345`):** `Printer`, `defaultReceiptPrinter`, `CartItemUI` e `lastSaleResult` não usados; botão `-` ativo em qty 1; catálogo clicável durante `isProcessingSale`.
  - **Correção:** Bloquear checkout sem `activeSession`, integrar `useAuth()` e terminal selecionado, unificar precificação, desacoplar `loadCatalog` de filtros, proteger atalhos de teclado e imprimir totais retornados pela RPC.

#### 61. `f:\sorveteria\pages\Products.tsx` (602 linhas)
- **Propósito:** Cadastro, edição de preços e desativação de produtos.
- **Achados:**
  - **[ALTO] `Caixa` Pode Alterar Preços e Excluir Produtos (`L25-26, L144-209, L328-334, L429-443`):** Rota `/products` permite `Caixa`, mas a tela não consulta `useAuth()`/`hasRole()` e libera CRUD completo de preços.
  - **[ALTO] Aceita Preço Negativo ou `R$ 0,00` (`L144-185, L491-499`):** `parseFloat(formData.price.replace(',', '.')) || 0` grava `-10` ou transforma texto inválido em `R$ 0,00`.
  - **[ALTO] Modal Fecha no Erro e Erro Desmonta a Tela Inteira (`L154-192, L224-235`):** `setShowModal(false)` roda mesmo se `success === false`; erros de formulário setam o `error` global de `useProducts`, trocando toda a página por uma tela de erro sem botão de retry.
  - **[ALTO] `image_url` Sem Validação de Protocolo (`L162, L177, L368-369, L565-571`):** Aceita `javascript:`/`data:` e não tem `onError` fallback na `<img>`.
  - **[MÉDIO] Auditoria, `confirm()`, Duplicação de Abas (`L49-88, L146, L196-209, L505-514`):** Sem `auditService`, usa `window.confirm`, falta lock em delete, falha em `getCategories` deixa select vazio, e sabor em categoria "cobertura" aparece em duas abas.
  - **[BAIXO] Qualidade (`L20, L35, L60, L129, L188, L205, L524`):** Uso de `any` e import morto `Layers`.
  - **Correção:** Aplicar modo somente leitura para `Caixa`/`Produção`, validar `Number.isFinite(priceNum) && priceNum > 0` e URL `http(s):`, só fechar modal em sucesso, separar erro de mutação e auditar alterações de preço.

#### 62. `f:\sorveteria\pages\Inventory.tsx` (552 linhas)
- **Propósito:** Painel de insumos, movimentações manuais e cubas no balcão.
- **Achados:**
  - **[CRÍTICO] Omite `activeEmployeeId` e `activeTerminalId` para `<ReconcileTubModal>` (`L537-545`):** Provoca envio de UUID nulo `00000000-...` em toda reconciliação de cuba.
  - **[ALTO] Coluna Categoria Sempre Exibe `'-'` (`L50, L57, L258-260`):** `ingData as any` esconde que `ingredientService.getIngredients` retorna `ingredient_categories.name` em vez de `category_name`.
  - **[ALTO] Problemas no Modal de Movimentação (`L72-108, L145-154, L426-534`):** `qty <= 0` impede zerar saldo via `ADJUST`; label não avisa que `ADJUST` sobrescreve estoque total; `notification` fica escondida **atrás** do modal; além da escrita não-atômica de `inventoryService.recordMovement`.
  - **[ALTO] `closeTub` Inseguro (`L351-361`):** Sem `try/catch`, sem lock contra duplo clique, usa `window.confirm()`, e zera cuba sem registrar perda em `stock_losses` nem `audit_logs`.
  - **[MÉDIO] UX & Performance (`L30, L45-66, L126-132, L215, L247-287, L389-418`):** `lowStockList` é consultado e nunca exibido; erro em `loadData` é silenciado; botão Atualizar sem `disabled`; sem empty states; aba de cubas mistura cubas vazias.
  - **[BAIXO] Qualidade (`L8-17, L32, L57, L61, L103, L475`):** 5 imports mortos e `any`.
  - **Correção:** Passar `user.id` e terminal válido para `ReconcileTubModal`, normalizar `category_name`, permitir `0` em ajuste exibindo erros dentro do modal, tratar erros/perdas em `closeTub` e filtrar cubas ativas.

#### 63. `f:\sorveteria\pages\Employees.tsx` (529 linhas)
- **Propósito:** Gestão de colaboradores, cargos e PINs.
- **Achados:**
  - **[CRÍTICO] Escalação Vertical de Privilégios (`L18, L72-135, L349-358, L481-490`):** `Gerente` acessa `/employees`, `user` extraído de `useAuth()` nunca é verificado, permitindo ao `Gerente` criar, promover, editar PIN ou inativar um `Administrador` (inclusive a si mesmo ou ao último Admin).
  - **[CRÍTICO] PINs Trafegados e Exibidos em Texto Puro (`L44-47, L67, L91, L121, L328-335, L497-505`):** `SELECT *` traz todos os PINs em claro e o `<input type="text">` exibe o PIN do Admin e de todos os funcionários na tela.
  - **[CRÍTICO] Bypass de Auditoria e PIN Duplicado Quebra Login (`L84-95, L115-126`):** Chama `supabase.from('employees')` direto sem `auditService` e sem unicidade de PIN (PIN duplicado quebra `.single()` no `AuthContext` para ambos os funcionários).
  - **[ALTO] Validação, Double-Submit e Apagamento Acidental de PIN (`L76-79, L91, L108-135, L326, L417, L428-435, L516-521`):** Criação aceita PIN alfabético `"abcd"` e nome em branco, permite duplo clique e usa `alert()`; edição com PIN vazio grava `pin_code: null`, bloqueando o colaborador.
  - **[MÉDIO] Sincronização de Estado (`L41-59, L99-100`):** `selectedEmployee` fica desatualizado após salvar; erros em `loadEmployees` são silenciados; inativar o próprio usuário não encerra sua sessão.
  - **[BAIXO] Qualidade (`L18, L205, L438`):** `user` não usado, modal sem `Escape`, `charAt(0)` sem guarda.
  - **Correção:** Gerenciar colaboradores via RPCs com RBAC (somente Admin gerencia Admins), armazenar apenas `pin_hash` (campo write-only `password`), exigir unicidade `/^\d{4,6}$/`, auditar toda mutação e atualizar/encerrar sessão afetada.

#### 64. `f:\sorveteria\pages\Settings.tsx` (299 linhas)
- **Propósito:** Configurações visuais, notificações e ações de sistema.
- **Achados:**
  - **[ALTO] Botões Críticos Inertes (`L256-291`):** `"Fazer Backup dos Dados"` e `"Limpar Dados Antigos"` não possuem `onClick` algum.
  - **[ALTO] Preferências Efêmeras (`L9-14, L26-31, L84-203`):** Toggles de notificação ficam apenas em `useState` local e não são salvos nem consumidos pelo sistema.
  - **[MÉDIO] Bug de Tema Escuro (`L5-7, L16-24`):** `localStorage` `'theme'` nunca é lido no boot do app e é sobrescrito para `'light'` ao abrir `/settings`.
  - **[MÉDIO] RBAC & Dados Hardcoded (`L4, L205-254`):** Permite `Gerente` contrariando regra do app; exibe versão fixa `"v1.0.0"` (conflita com `"V2"`), loja `"Sorveteria Gelato"` e data fixa `"26 de Novembro de 2025"`.
  - **[BAIXO] A11y (`L69-80, L105-200, L263, L277`):** 5 toggles sem `role="switch"`, `aria-checked`, `aria-label` e `type="button"`.
  - **Correção:** Persistir tema no bootstrap, conectar preferências/loja ao `settingsService`, restringir `/settings` a `Administrador`, implementar backup/expurgo auditados (ou removê-los até existir backend) e adicionar atributos ARIA.

#### 65. `f:\sorveteria\pages\Production.tsx` (357 linhas)
- **Propósito:** Painel de ordens de produção (bateladas) e KPIs fabris.
- **Achados:**
  - **[ALTO] Selo Falso `"Cubas geradas"` (`L319-324`):** Exibe `"Cubas geradas"` para todo lote `COMPLETED`, mesmo quando 0 cubas foram criadas (fórmulas base ou falha silenciada em `completeBatchWithTubs`).
  - **[ALTO] Race Condition & Cancelamento Inseguro (`L35-45, L309-315`):** `handleCancelBatch` sem lock por lote (`cancellingId`), aceita motivo vazio, usa `window.prompt`/`alert`, chama `loadBatches()` sem `await` e `cancelBatch` permite sobrescrever lote `COMPLETED` para `CANCELLED` sem audit log.
  - **[MÉDIO] RBAC & Status `PLANNED` (`L9, L12, L35-45, L162, L243-259, L299-324`):** Qualquer operador `Produção` cancela lotes de terceiros; status `'PLANNED'` não tem aba, badge nem ação.
  - **[MÉDIO] Cálculo de `avgEfficiency` (`L62-72`):** `Math.max(1, totalPlanned)` distorce eficiência de lotes `< 1 kg` e retorna `'100'` quando não há lotes concluídos.
  - **[BAIXO] UX & Robustez (`L23-33, L51, L90-96, L129, L153, L263, L270, L274`):** Erro silenciado em `loadBatches`, refresh sem `disabled`, `batch_code` sem optional chaining, sem formatação pt-BR/paginação.
  - **Correção:** Consultar contagem real de cubas por lote, substituir `prompt`/`alert` por modal com motivo obrigatório + RBAC + lock, suportar `'PLANNED'`, corrigir `avgEfficiency` e exibir estado de erro.

#### 66. `f:\sorveteria\pages\Recipes.tsx` (551 linhas)
- **Propósito:** Gestão de fórmulas de fabricação (com diagnóstico técnico) e fichas comerciais.
- **Achados:**
  - **[CRÍTICO] Troca de Aba Não Recarrega Receitas (`L46-47, L140-174`):** Clica em `"Fichas de Venda / Montagem (Balcão)"`, mas `useRecipes` não recebe `setFilter`, mantendo apenas fórmulas de `MANUFACTURING` na tela!
  - **[ALTO] Metas `0%` Descartadas por Truthiness (`L34-39`):** Sorbets base água com `target_fat_pct = 0` ou `target_msnf_pct = 0` perdem as metas do diagnóstico.
  - **[ALTO] Custo Obsoleto, Erro de Unidade & Cálculo Duplicado (`L236-240, L305, L313, L356, L509`):** Mistura `recipe.total_cost` congelado com massa calculada ao vivo, herda erro de 1000x em `g`/`ml` e recalcula `calculateFormulation` 2x por receita expandida sem `useMemo`.
  - **[MÉDIO] Contador Hardcoded & RBAC (`L47, L118-135, L171-173, L460`):** Exibe texto fixo `"6 Fichas Ativas"`; permite `Produção` aprovar fórmulas direto como `'APPROVED'`; sem UI de edição/arquivamento; `key={index}`.
  - **Correção:** Chamar `setFilter` ao alternar aba (e sincronizar `useRecipes`), usar `!= null` / `??`, usar custos vivos memoizados, tornar contagem dinâmica e restringir aprovação a Admin/Gerente.

#### 67. `f:\sorveteria\pages\Ingredients.tsx` (767 linhas)
- **Propósito:** Cadastro de matérias-primas e ficha técnica físico-química.
- **Achados:**
  - **[ALTO] Filtro de Categorias, Busca por Fornecedor e Coluna Categoria Quebrados (`L95-110, L317, L372`):** Lê `category_name` e `supplier_name` inexistentes (PostgREST retorna objetos aninhados), deixando todos os itens como `"Sem categoria"`.
  - **[ALTO] Parser pt-BR Destrutivo, Fallback Densidade `1.0` e Troca de Unidade (`L194-196, L228-237, L524-706`):** `"1.250,50"` vira `1.25` (1000x menor!); aceita negativos e `> 100%`; força `density_g_ml = 1.0`; permite mudar `unit` corrompendo estoques e custos.
  - **[ALTO] Salvamento Não-Atômico, Bypass de `required` e Campo Oculto (`L62, L164, L200-242, L502-739`):** Cria ingrediente e salva perfil em passos separados sem rollback; trocar para aba Técnica desmonta `required` de `name`/`costPerUnit` gravando custo `0`; `techNotes` não possui input na UI.
  - **[ALTO] Sem RBAC nem Auditoria (`L200-263, L289-295, L429-443`):** Permite `Produção` editar `current_stock` e `cost_per_unit` direto sem auditoria e excluir insumos em uso com `confirm()` nativo sem trava de duplo clique.
  - **[BAIXO] UX (`L22-25, L67-89, L281-287`):** Erro silencioso no load, sem paginação, refresh sem `disabled`, 3 imports mortos.
  - **Correção:** Normalizar categoria/fornecedor no serviço, usar parser pt-BR estrito sem fallback `1.0`, validar campos antes de submeter em qualquer aba, restringir edição de custo/estoque e exclusão por RBAC + auditoria.

#### 68. `f:\sorveteria\pages\CostAnalysis.tsx` (397 linhas)
- **Propósito:** Análise de custos, markup, margem e lucratividade.
- **Achados:**
  - **[CRÍTICO] Fallback Silencioso para Dados Mock (`L6, L52-58`):** Em falha ou retorno vazio do Supabase, exibe `STATIC_RECIPES`/`STATIC_PRODUCTS` de `constants.ts` (preços de R$ 5,00) sem qualquer aviso visual.
  - **[ALTO] Card "Menor Margem" Calcula Menor Lucro (R$) (`L122-124, L193-201`):** `reduce` compara `p.profit` em reais enquanto o título afirma "Menor Margem" (%).
  - **[ALTO] Categoria Sempre `"Geral"`, Picolé +R$ 0,14 Hardcoded e Custo Zero Infla Média (`L70-83`):** Lê `product.category` (inexistente) em vez de `categories.name`; soma R$ 0,14 fixo gerando dupla contagem se receita já incluir palito/embalagem; produtos sem receita entram com margem 100%.
  - **[ALTO] `costKg` Diverge de `Recipes.tsx` (`L218-220`):** Usa `total_cost` estático / `yield` nominal em vez de `calculateFormulation`.
  - **[MÉDIO] UX (`L39, L129-130, L189, L199`):** `loading` nunca é renderizado (pisca `0.0%`), legenda `'Alta (>50%)'` contradiz `>= 50`, null renderiza `' (%)'`.
  - **Correção:** Remover fallback mock e exibir erro real, calcular menor margem por `p.margin`, usar `getProductsWithCost()`, remover magic number `0.14` e unificar cálculo de custo/kg.

#### 69. `f:\sorveteria\pages\Reports.tsx` (275 linhas)
- **Propósito:** Relatórios financeiros e exportação CSV.
- **Achados:**
  - **[CRÍTICO] Períodos Incompatíveis + Inclusão de Cancelados + Truncamento de 1.000 Linhas (`L38-43, L116-140`):** Mistura `monthSalesTotal` (mês), `todayOrdersCount` (hoje) e `averageTicket` (hoje) sob rótulos genéricos; herda contagem de pedidos cancelados (inclusive criados pelos testes!) e truncamento de 1.000 linhas de `reportService`.
  - **[ALTO] CSV Formula Injection (CWE-1236) + Escape/Encoding Quebrado + Export Truncado em 25 Linhas (`L42, L60-79`):** Interpola campos sem neutralizar `=`, `+`, `-`, `@`, `\t`, `\r`, não escapa `"`, não inclui BOM `\uFEFF`, vaza `ObjectURL` (`revokeObjectURL` ausente) e exporta só os 25 pedidos exibidos.
  - **[MÉDIO] UX & Código Morto (`L10-20, L35-54, L97-103`):** Sem erro visual, sem paginação, refresh sem `disabled`, 5 imports mortos.
  - **Correção:** Alinhar filtro de período único com RPCs server-side excluindo cancelados, implementar `escapeCsvCell` seguro com BOM + `revokeObjectURL`, e exportar todo o período filtrado.

#### 70. `f:\sorveteria\pages\AuditLogs.tsx` (311 linhas)
- **Propósito:** Visualização e filtragem de eventos de auditoria.
- **Achados:**
  - **[ALTO] Desvio de Timezone (UTC vs BRT) + Limite Fixo 150 Sem Paginação (`L38-43, L60-68, L175-194`):** Delega datas locais a `auditService`, perdendo eventos entre 21h e 23h59 BRT; trunca em 150 linhas sem aviso nem paginação.
  - **[ALTO] Exclui Funcionários Inativos e Omite Ações Críticas (`L44, L56-58, L70-95, L139-150`):** Usa `getCashiers()` (só `'Active'`) em todo filtro alterado e omite `PRODUCTION_DEVIATION_AUTHORIZED` e eventos de login no seletor/badges.
  - **[MÉDIO] Concorrência, Crash em `details` e UX (`L34-68, L99, L283-295`):** Sem guarda de race condition nos filtros; erro silenciado; buscar `"null"` dá falso match em `JSON.stringify(null)`; `Object.entries(log.details)` sem checar tipo objeto; falta padding no container; 11 imports mortos.
  - **Correção:** Converter filtro de data no fuso local, paginar no servidor, listar todos os funcionários (inclusive inativos) em `useEffect` único, incluir todas as ações de auditoria e proteger `Object.entries`.

---

### 3.9 Suíte de Testes e Gates de Deploy (4 arquivos)

#### 71. `f:\sorveteria\tests\auth_and_production_checks.mjs` (146 linhas)
- **Propósito:** Verificação automatizada de login por PIN e produção de lotes.
- **Achados:**
  - **[CRÍTICO] Credenciais, Chave JWT e PINs de Produção Hardcoded (`L3-4, L33, L43, L53`):** Fallback literal para URL e `VITE_SUPABASE_ANON_KEY` do projeto em produção + consultas diretas usando PINs reais (`1234`, `5678`, `9999` de Administrador), confirmando que `employees.pin_code` está legível anonimamente.
  - **[ALTO] Poluição do Banco de Produção (`L88-122`):** Insere `production_batches` diretamente no banco vivo e apenas marca como `CANCELLED` (sem `try/finally` nem banco de staging).
  - **[ALTO] Falso-Positivo & Cobertura Rasa (`L73-84, L88-132`):** Pula toda a Seção 3 retornando exit code `0` se não houver receitas; testa `.insert()`/`.update()` direto sem exercitar `productionService.createBatch`, RPC `complete_production_batch` ou geração de cubas; verificação de cubas apenas executa `count` (`head: true`).
  - **Correção:** Exigir env vars isoladas (`TEST_SUPABASE_URL`), nunca apontar para produção, testar ciclo completo de serviços/RPCs e limpar fixtures em `try/finally`.

#### 72. `f:\sorveteria\tests\formulation_module_suite.mjs` (516 linhas)
- **Propósito:** Suíte de 12 testes do motor de formulação e produção.
- **Achados:**
  - **[CRÍTICO] Import Quebrado Impede Execução (`L2-9`):** Importa `../services/formulationEngine.js`, que não existe (só existe `.ts`, sem script de build/runner TS no `package.json`) → falha imediatamente com `ERR_MODULE_NOT_FOUND`.
  - **[CRÍTICO] Testes Falso-Positivos (`assert(true, ...)`) (`L381-433, L471-502`):** Testes 11 e 12 ignoram erros/resultados das queries e chamam literalmente `assert(true, ...)`; Teste 8 nunca testa bloqueio sem autorização; Teste 9 testa aritmética local (`5.0 / 10.0`); imports `normalizeMassInGrams`, `calculatePricingMetrics`, `formatPtBrStock` nunca são testados.
  - **[CRÍTICO] Credenciais & UUID de Produção Hardcoded (`L11-12, L385-407, L465`):** URL/JWT de produção como fallback, `recipe_id` fixo, mutação em produção fora de `try/finally`, e assert frágil `commercialRecipes?.length === 6`.
  - **Correção:** Adotar `vitest` / `tsx`, substituir `assert(true)` por testes reais de integração e unidade, isolar contra banco local e limpar em `try/finally`.

#### 73. `f:\sorveteria\tests\sprint9_automated_checks.mjs` (243 linhas)
- **Propósito:** Suíte de homologação do Sprint 9 (PDV, precificação progressiva, RPCs).
- **Achados:**
  - **[CRÍTICO] Mutação Permanente no Banco de Produção (`L3-4, L146-206`):** Conecta por padrão ao banco vivo, executa `finalize_sale` (gravando pedido real, pagamento e audit log) e depois `cancel_sale` com UUID nulo `00000000-...`, deixando registros `'Cancelled'` permanentes que **inflam o faturamento oficial em `Reports.tsx`/`Dashboard.tsx`** devido ao bug de filtro de cancelados!
  - **[ALTO] 57% de Tautologias + Skip Silencioso (`L29-102, L116-118, L243`):** Grupos 1–4 (12 de 21 assertions) testam apenas contas inline em variáveis locais sem importar código da aplicação; Grupo 5 pula testes de RPC se não achar `'Chocolate'` sem falhar; `runTests()` não possui `.catch()` com `process.exit(1)`.
  - **Correção:** Bloquear execução contra URL de produção, remover JWT hardcoded, importar helpers reais do PDV e falhar explicitamente se fixtures não existirem.

#### 74. `f:\sorveteria\tests\verificacao_obrigatoria_deploy.mjs` (305 linhas)
- **Propósito:** Gate obrigatório de verificação pré-deploy das bases formuladas.
- **Achados:**
  - **[CRÍTICO] Import Quebrado Impede Execução (`L2-7`):** Importa `../services/formulationEngine.js` inexistente (`ERR_MODULE_NOT_FOUND`).
  - **[CRÍTICO] URL e Chave JWT de Produção Hardcoded (`L9-10`):** Fallback literal para o projeto live.
  - **[ALTO] Null Dereference Sem Guarda (`L67-69, L80, L129, L167, L194, L223, L305`):** Acessa `.recipe_items` sem validar se `baseBrancaV2`, `baseBrancaV1` ou `baseAcai` foram encontrados, e `run()` não possui `.catch()`.
  - **[MÉDIO] Fragilidade & Erros Ignorados (`L6, L86-87, L112-115, L229-230, L269-293`):** Verificação 6 ignora `error` das queries e fixa contagem `=== 6`; fallback `density || 0` nas linhas 229–230 mascara líquidos sem densidade.
  - **Correção:** Executar via `tsx`/`vitest` apontando para `.ts`, exigir env vars sem fallback, validar existência antes de dereferenciar e checar erros de query.

---

## 4. Plano de Ajustes Necessários (Roadmap Priorizado)

### Fase P0 — Correções Emergenciais (Segurança, Banco e Corrupção Ativa)
1. **Autenticação & Gestão de PIN Segura:**
   - Remover o backdoor `password === 'admin123'` e fallback `empData.pin_code` em `contexts/AuthContext.tsx`.
   - Remover o fallback de `role: 'Administrador'` para usuários sem vínculo em `employees`.
   - Remover os botões de PINs demo (`1234`/`5678`/`9999`) de `pages/Login.tsx` em builds de produção (`import.meta.env.DEV` apenas).
   - Substituir validação client-side de `employees.pin_code` (`AuthContext`, `SwitchUserModal`, `NewBatchModal`) por RPC/Edge Function que compare **hash** (`pgcrypto`/`bcrypt`), implemente rate limiting/lockout após 5 falhas, registre `LOGIN_PIN_FAILED` e emita sessão JWT real do Supabase Auth (nunca armazenar `pin_code` no `localStorage`).
   - Impedir `Gerente` de visualizar/criar/editar/promover `Administrador` (corrigir `AuthContext.hasRole` e `pages/Employees.tsx`, além de constraint/RPC no PostgreSQL); exigir `pin_code` numérico único (`/^\d{4,6}$/`) sem exibir PINs em `SELECT` nem em `<input type="text">`.
2. **Hardening Real de RLS e RPCs no Supabase:**
   - Substituir todas as políticas `USING (true)` / `WITH CHECK (true)` para `{public}` por políticas autenticadas baseadas em `auth.uid()` → `employees.auth_user_id` e papel (`Administrador`, `Gerente`, `Produção`, `Caixa`).
   - Revogar `EXECUTE` da role `anon` (e restringir `authenticated` por role interna) nas RPCs `SECURITY DEFINER`: `finalize_sale`, `cancel_sale`, `complete_production_batch` e `reconcile_tub`.
   - Adicionar `SET search_path = public` em `complete_production_batch` (corrigindo Advisor `0011`).
3. **Eliminação da Baixa Dupla (200%) e Erro de Unidade (1000x) em Estoque/Produção:**
   - Na RPC `complete_production_batch`: adicionar `SELECT ... FOR UPDATE` no lote, exigir `status IN ('PLANNED', 'IN_PROGRESS')`, validar `p_produced_quantity > 0` e `p_loss_quantity >= 0`, converter `ri.quantity` de `ri.unit` para `ing.unit` (via `density_g_ml` quando volume↔massa), **remover o `UPDATE ingredients` redundante** (deixando uma única fonte da verdade com o trigger, ou remover o trigger e atualizar exclusivamente via RPCs atômicas), e incluir a criação das cubas (`status = 'AVAILABLE'`) **dentro da mesma transação**.
   - Em `services/inventoryService.ts`: substituir `recordMovement` por RPC transacional única aceitando `'IN' | 'OUT' | 'ADJUSTMENT'` (removendo `'LOSS'`/`'ADJUST'` que violam `CHECK`), com conversão para `ingredients.unit`, validação de `quantity` e `employee_id`.
4. **Correção Emergencial do Módulo de Caixa, Vendas e Cubas:**
   - Em `services/cashRegisterService.ts`: alinhar `status` para `'OPEN' | 'CLOSED'` e `movement_type` para `'SUPPLY' | 'BLEED'`; mapear `payment_method` para `'DINHEIRO'`, `'PIX'`, `'CARTAO_DEBITO'`, `'CARTAO_CREDITO'`, `'VALE_REFEICAO'`, `'OUTRO'`; descontar `change_amount`; excluir `status = 'Cancelled'`; substituir filtro `.includes('Fundo de troco inicial')` por coluna booleana; migrar abertura/movimentação/resumo/fechamento para RPCs com índice único parcial de caixa aberto por terminal.
   - Em `finalize_sale` (RPC): exigir `v_session_id` válido de sessão `'OPEN'`; exigir `payments` não vazio cobrindo `v_calculated_total` quando `total > 0`; validar `v_discount >= 0` e limite/autorização; ler `tare_weight` da tabela `containers`; corrigir baixa de cubas para todos os sabores (não só `is_premium`) usando `'IN_USE'` / `'EMPTY'` em MAIÚSCULAS; corrigir `generate_order_number` para voltar a usar `SEQUENCE`.
   - Em `reconcile_tub` (RPC) e `services/tubService.ts`: gravar `'IN_USE'` e `'EMPTY'` em **MAIÚSCULAS** compatíveis com `tubs_status_check`, validar pesos `>= 0` e `FOR UPDATE`.
5. **Fechamento de Brechas de Injeção, Segredos e CVEs:**
   - Escapar todo HTML dinâmico e isolar `iframe` (`sandbox`/DOM API/`srcdoc`) em `services/printer/ReceiptPrinterAdapter.ts`.
   - Substituir `.or()` interpolado em `services/customerService.ts` por RPC parametrizada e reduzir projeção de PII (LGPD).
   - Remover `process.env.API_KEY` e `process.env.GEMINI_API_KEY` de `vite.config.ts`, mover `public/BASE BRANCA 3.xlsm` para fora de `public/`, e executar `npm audit fix` / atualizar `react-router-dom` e `vite`.

---

### Fase P1 — Integridade Financeira, Operacional e Técnico-Química
1. **PDV, Carrinho e Hardware de Balança:**
   - Integrar `useAuth()` em `hooks/usePOS.ts`, `pages/NewOrder.tsx` e `components/POSLayout.tsx` (eliminando operador `cashiers[0]` e `"Operador PDV"` / `"CAIXA-01"` hardcoded); bloquear checkout sem caixa aberto e ocultar link `/dashboard` de `Caixa` em `POSLayout`.
   - Unificar fórmula de preço de bolas (`pricing_rules` + `is_premium`/`premium_surcharge` + `container.price`) entre `ScoopSelectionModal.tsx`, `WeightSelectionModal.tsx` e `usePOS.ts`, salvando preço unitário composto para que `updateItemQuantity` multiplique corretamente; usar retorno `result.total` da RPC no cupom.
   - Em `CheckoutModal.tsx` e `usePOS.ts`: adicionar `useRef` lock síncrono anti-duplo-clique, persistir `idempotency_key` por tentativa de checkout, recalcular `change_amount` dinamicamente (impedindo troco em Cartão/PIX), corrigir parsing BRL e resetar estado ao abrir/mudar total.
   - Em `WeightSelectionModal.tsx`, `services/scale/index.ts` e `WebSerialScaleAdapter.ts`: incluir `isSerialConnected` nas deps do `useEffect`, zerar `ManualScaleAdapter` ao abrir, desconectar porta ao trocar para manual, aguardar `releaseLock()` antes de `port.close()`, preservar sinal negativo no frame e tratar desconexões físicas.
2. **Produção, Formulação, Receitas e Insumos:**
   - Em `services/productionService.ts`, `CompleteBatchModal.tsx` e `Inventory.tsx`: corrigir select de `recipes` (`yield` em vez de `yield_quantity, yield_unit`), preservar `product_id`, passar `user.id` e `terminalId` reais (jamais `00000000-...`), converter unidades no comparador de estoque de `NewBatchModal.tsx`, carregar todas as metas/tolerâncias usando `!= null` e atualizar `Production.tsx` para exibir contagem real de cubas e suportar status `'PLANNED'`.
   - Em `services/formulationEngine.ts`: receber `ingredientUnit` e converter via densidade no cálculo de custo; validar `Number.isFinite` em todas as entradas; fixar PAC da lactose em `1.00`; remover heurística `> 5` que destrói sal/álcool/edulcorantes; corrigir fallback `podFactor || 1.00` para `??`; aplicar `extractTechnicalProfile` em `calculateClosingIngredient`; marcar diagnóstico `PENDING` quando `hasDataError = true`.
   - Em `services/ingredientTechnicalService.ts`: preservar `density_g_ml: null` quando não informado e incluir todos os campos no `upsert` sem zerar parciais.
   - Em `services/recipeService.ts` e `schema.sql`: criar RPC transacional `replace_recipe_items`, migrar `recipes.yield` para `NUMERIC(10,3)`, corrigir trigger `calculate_recipe_item_cost` para converter unidades, usar `?? null` em metas `0%`, e trocar `UNIQUE(product_id)` por índice parcial por `(product_id, recipe_type) WHERE is_active = true`.
   - Em `pages/Recipes.tsx` + `hooks/useRecipes.ts`: sincronizar `setFilter` com a aba ativa para carregar fichas comerciais, memoizar métricas e usar custos vivos.
   - Em `pages/Ingredients.tsx` + `services/ingredientService.ts`: mapear `category_name`/`supplier_name`, usar parser pt-BR estrito, validar antes de submeter na aba Técnica e bloquear mudança de unidade de insumo em uso.
3. **Relatórios, Dashboard e Análise de Custos:**
   - Em `services/reportService.ts`, `pages/Reports.tsx` e `pages/Dashboard.tsx`: criar RPCs agregadas no PostgreSQL excluindo `status = 'Cancelled'`, descontando `change_amount`, alinhando janela de período única e timezone `America/Sao_Paulo`, adicionando paginação e corrigindo **CSV Formula Injection** (CWE-1236) + BOM `\uFEFF` + `URL.revokeObjectURL`.
   - Em `pages/CostAnalysis.tsx`: remover fallback silencioso para `constants.ts`, calcular "Menor Margem" por `p.margin`, remover o magic number `0.14` de picolé e usar custos vivos consistentes com `Recipes.tsx`.

---

### Fase P2 — Consolidação de Banco, Tipagem Estrita e Performance
1. **Versionamento e Sincronização de Schema:** Exportar e versionar no Git (ex.: `supabase/migrations/`) todas as tabelas, colunas, constraints, índices e RPCs existentes no banco vivo (`pricing_rules`, `production_batches`, `stock_losses`, `tub_reconciliations`, `loyalty_transactions`, `cancel_sale`, `reconcile_tub`, `finalize_sale` v2).
2. **Tipagem Estrita no Frontend:** Regenerar `lib/database.types.ts`, tipar `createClient<Database>` em `lib/supabase.ts`, instalar `@types/react` e `@types/react-dom`, habilitar `"strict": true` no `tsconfig.json` e eliminar `any` dos serviços, hooks e páginas.
3. **Otimização de Banco e Queries:** Criar índices cobrindo as 27 Foreign Keys apontadas pelo Advisor `0001`, consolidar as 50 policies permissivas redundantes (`0006`) e corrigir `auth_rls_initplan` (`0003`).
4. **Correção de React Hooks & Waterfall:** Remover dependências cíclicas de `loadCatalog` em `hooks/usePOS.ts` (corrigindo também o botão "Todos"), separar `fetchError` de erros de mutação em `useProducts`/`useIngredients`/`useRecipes`, adicionar `useCallback` e `requestIdRef`/cleanup contra race conditions.
5. **Proteção de Rotas e RBAC na UI:** Redirecionar `/` em `App.tsx` conforme o papel do usuário; tornar `Products.tsx` somente leitura para `Caixa`/`Produção`; restringir `/settings` e ações administrativas a `Administrador`; adicionar `ErrorBoundary` global.

---

### Fase P3 — Qualidade, UX, PWA e Suíte de Testes Confiável
1. **PWA e Assets Locais:** Corrigir `start_url` em `public/manifest.json` para `"./#/pos"`, hospedar logos e fontes localmente (removendo dependência de `lh3.googleusercontent.com/aida-public`), corrigir bootstrap de tema escuro (`localStorage.getItem('theme')`), e implementar ou remover os botões inertes de Backup/Limpeza em `pages/Settings.tsx`.
2. **Acessibilidade e UX:** Remover `user-scalable=no` de `index.html`, substituir `window.alert`/`confirm`/`prompt` por modais acessíveis (`role="dialog"`, `aria-modal`, `htmlFor`, `inputMode`), adicionar suporte a teclado físico em `Login.tsx`, `SwitchUserModal.tsx` e `WeightSelectionModal.tsx`, e tornar `Layout.tsx`/`Sidebar.tsx` responsivos para mobile.
3. **Reconstrução da Suíte de Testes:** Adotar `vitest` (com script `"test"` em `package.json`), remover todas as credenciais e UUIDs de produção dos arquivos `tests/*.mjs`, bloquear execução em banco produtivo, substituir todas as tautologias `assert(true, ...)` por testes reais de integração e unidade (cobrindo `formulationEngine.ts`, cálculo de PDV, ciclo de caixa, RPCs de venda/produção/reconciliação e RBAC) em ambiente local/staging isolado.

---

## 5. Checklist de Cobertura Integral (100% dos Arquivos Auditados)

- **Configuração, Ambiente, Core & PWA (21 + `.xlsm`):** `.env`, `.env.example`, `.env.local`, `.gitignore`, `package.json`, `tsconfig.json`, `vite.config.ts`, `tailwind.config.js`, `postcss.config.js`, `metadata.json`, `README.md`, `index.html`, `index.tsx`, `index.css`, `public/manifest.json`, `public/favicon.svg`, `public/BASE BRANCA 3.xlsm`, `App.tsx`, `constants.ts`, `types.ts`, `lib/supabase.ts`, `lib/database.types.ts` — **Auditados**
- **Contextos (1):** `contexts/AuthContext.tsx` — **Auditado**
- **SQL & Banco Vivo (4 + Live DB):** `schema.sql`, `seed.sql`, `supabase_sprint1_security_and_schema.sql`, `supabase_formulation_module.sql` + PostgreSQL live (`odcqfmkmfasptnqzypcl`) — **Auditados**
- **Serviços (19):** `auditService.ts`, `cashRegisterService.ts`, `customerService.ts`, `formulationEngine.ts`, `ingredientService.ts`, `ingredientTechnicalService.ts`, `inventoryService.ts`, `orderService.ts`, `productionService.ts`, `productService.ts`, `recipeService.ts`, `reportService.ts`, `settingsService.ts`, `tubService.ts`, `printer/ReceiptPrinterAdapter.ts`, `scale/index.ts`, `scale/ManualScaleAdapter.ts`, `scale/ScaleAdapter.ts`, `scale/WebSerialScaleAdapter.ts` — **Auditados**
- **Hooks (4):** `useIngredients.ts`, `usePOS.ts`, `useProducts.ts`, `useRecipes.ts` — **Auditados**
- **Componentes (14):** `CashRegisterModal.tsx`, `CheckoutModal.tsx`, `CompleteBatchModal.tsx`, `Layout.tsx`, `ManufacturingFormulaModal.tsx`, `NewBatchModal.tsx`, `POSLayout.tsx`, `ProtectedRoute.tsx`, `RecipeModal.tsx`, `ReconcileTubModal.tsx`, `ScoopSelectionModal.tsx`, `Sidebar.tsx`, `SwitchUserModal.tsx`, `WeightSelectionModal.tsx` — **Auditados**
- **Páginas (13):** `Login.tsx`, `Dashboard.tsx`, `NewOrder.tsx`, `Products.tsx`, `Inventory.tsx`, `Employees.tsx`, `Settings.tsx`, `Production.tsx`, `Recipes.tsx`, `Ingredients.tsx`, `CostAnalysis.tsx`, `Reports.tsx`, `AuditLogs.tsx` — **Auditadas**
- **Testes (4):** `auth_and_production_checks.mjs`, `formulation_module_suite.mjs`, `sprint9_automated_checks.mjs`, `verificacao_obrigatoria_deploy.mjs` — **Auditados**
