# Documentação Inicial do SaaS — Agente Conversacional para Gestão de Conteúdo no Instagram

## 1. Visão Geral da Aplicação

Este SaaS tem como proposta central funcionar como uma plataforma inteligente de gestão, criação, agendamento e publicação de conteúdos para múltiplas contas de Instagram, utilizando um agente conversacional como principal interface de operação.

A aplicação não deve ser apenas um painel tradicional de social media, mas sim um ambiente onde o usuário conversa com um agente de IA capaz de entender solicitações em linguagem natural e executar ações reais dentro da plataforma. O usuário poderá pedir para criar conteúdos, personalizar publicações, organizar calendários, consultar posts agendados, editar conteúdos existentes e publicar automaticamente nas contas conectadas.

O agente deve atuar como uma espécie de assistente operacional de social media, sendo capaz de interpretar comandos, consultar dados internos, tomar decisões com base no contexto da conta e executar tarefas práticas relacionadas à produção e distribuição de conteúdo.

Em resumo, a aplicação será uma central de comando conversacional para gestão de conteúdo no Instagram.

---

## 2. Objetivo Principal

O objetivo principal do SaaS é permitir que usuários, empresas, agências, social medias e criadores de conteúdo consigam gerenciar várias contas de Instagram de forma mais produtiva, centralizada e automatizada.

A plataforma deve reduzir o esforço manual envolvido em tarefas como:

- pensar em ideias de conteúdo;
- transformar referências em posts;
- criar legendas;
- gerar hashtags;
- definir marcações;
- organizar calendário editorial;
- agendar publicações;
- consultar conteúdos futuros;
- revisar conteúdos antes da publicação;
- publicar posts automaticamente;
- manter consistência de linguagem entre diferentes contas.

O usuário deve conseguir operar boa parte do sistema por meio de conversas com o agente, evitando depender exclusivamente de formulários, menus e telas manuais.

---

## 3. Proposta de Valor

A proposta de valor do SaaS é oferecer uma plataforma onde a criação e gestão de conteúdo para Instagram acontecem de forma assistida por IA, com capacidade real de execução.

Diferente de uma ferramenta comum de agendamento, a aplicação deve permitir que o usuário diga o que deseja em linguagem natural e o agente conduza a operação.

Exemplos de comandos esperados:

```text
Crie 5 ideias de posts para a conta da minha loja de roupas para a próxima semana.
```

```text
Agende um post para sexta-feira às 18h com uma legenda mais descontraída.
```

```text
Use esse vídeo como referência e crie uma ideia parecida para a conta da pizzaria.
```

```text
Me mostre todos os posts agendados para a conta principal nesta semana.
```

```text
Altere a legenda do post de amanhã e adicione hashtags mais comerciais.
```

```text
Posta esse conteúdo agora no Instagram da marca X.
```

O diferencial está no fato de que o agente não apenas sugere ideias, mas também estrutura, salva, agenda, edita, consulta e publica os conteúdos.

---

## 4. Conceito Central da Aplicação

A aplicação será baseada na ideia de que cada conteúdo agendado corresponde a um post.

Um post é uma unidade de conteúdo que pode conter informações como:

- conta de Instagram associada;
- tipo de publicação;
- mídia principal;
- legenda;
- hashtags;
- marcações;
- localização;
- data e horário de publicação;
- status do post;
- referências utilizadas;
- instruções específicas do usuário;
- histórico de alterações;
- versão gerada pelo agente;
- aprovação ou revisão manual;
- resultado da publicação.

O agente conversacional deve ser capaz de trabalhar com esses posts durante todo o ciclo de vida do conteúdo: da ideia até a publicação.

---

## 5. Público-Alvo

A aplicação pode atender diferentes perfis de usuários, como:

### 5.1 Social medias

Profissionais que gerenciam contas de clientes e precisam produzir, agendar e revisar conteúdos com frequência.

### 5.2 Agências de marketing

Empresas que administram múltiplas marcas e precisam centralizar a produção de conteúdo, mantendo organização por cliente, conta e calendário.

### 5.3 Pequenas empresas

Negócios que precisam manter presença ativa no Instagram, mas não possuem equipe dedicada de marketing.

### 5.4 Criadores de conteúdo

Influenciadores, produtores digitais e especialistas que desejam acelerar a criação e organização de publicações.

### 5.5 Times internos de marketing

Equipes que precisam planejar campanhas, distribuir conteúdos e manter consistência de comunicação entre diferentes canais ou perfis.

---

## 6. Estrutura Geral do SaaS

A aplicação pode ser organizada em grandes módulos:

1. Módulo de usuários e organizações;
2. Módulo de contas de Instagram;
3. Módulo de agente conversacional;
4. Módulo de criação de conteúdo;
5. Módulo de referências;
6. Módulo de posts;
7. Módulo de agendamento;
8. Módulo de publicação;
9. Módulo de calendário editorial;
10. Módulo de personalização por marca;
11. Módulo de consulta e histórico;
12. Módulo de revisão e aprovação;
13. Módulo de métricas e relatórios, em uma etapa posterior.

---

## 7. Módulo de Usuários e Organizações

A aplicação deve permitir que diferentes usuários utilizem o sistema de forma organizada e segura.

Uma organização representa o ambiente principal de trabalho. Dentro dela podem existir usuários, contas de Instagram, posts, configurações e permissões.

### 7.1 Organização

A organização pode representar:

- uma agência;
- uma empresa;
- um time de marketing;
- um criador de conteúdo com equipe.

### 7.2 Workspaces

- Cada orgaização pode ter 1 ou mais workspaces
- Um workspace representa uma conta de instagram

### 7.3 Usuários

Cada usuário pode ter acesso a uma ou mais organizações, dependendo do modelo de permissões.

Exemplos de papéis possíveis:

- proprietário;
- administrador;
- editor;
- revisor;
- cliente;
- visualizador.

### 7.4 Permissões

O sistema deve permitir controlar o que cada usuário pode fazer.

Exemplos:

- conectar contas do Instagram;
- criar posts;
- editar posts;
- aprovar posts;
- excluir posts;
- publicar imediatamente;
- agendar publicações;
- visualizar calendário;
- acessar métricas;
- alterar configurações da marca.

---

## 8. Módulo de Contas de Instagram

O SaaS deve permitir que o usuário conecte e gerencie várias contas de Instagram.

Cada conta conectada deve possuir seu próprio contexto operacional, calendário, posts, configurações de linguagem e preferências de conteúdo.

### 8.1 Dados da conta

Cada conta de Instagram pode conter:

- nome da conta;
- username;
- foto de perfil;
- categoria ou nicho;
- descrição da marca;
- tom de voz;
- público-alvo;
- principais produtos ou serviços;
- palavras-chave relevantes;
- hashtags recorrentes;
- contas frequentemente marcadas;
- regras de comunicação;
- restrições de linguagem;
- horários preferenciais de publicação;
- tipos de conteúdo mais utilizados.

### 8.2 Múltiplas contas

A aplicação deve permitir que o usuário gerencie várias contas simultaneamente.

Exemplo:

- Conta A: loja de roupas;
- Conta B: restaurante;
- Conta C: mentor de negócios;
- Conta D: clínica estética.

O agente precisa saber em qual conta está trabalhando antes de criar, editar ou agendar conteúdos. Essa informação é o Workspace que ele está sendo ativado, cada workspace deve ter sua própria área do Agente

---

## 9. Módulo do Agente Conversacional

O agente conversacional será o centro operacional da aplicação.

Ele deve ser capaz de receber comandos em linguagem natural, interpretar a intenção do usuário, consultar dados internos, executar ações e retornar respostas úteis.

O agente não deve funcionar apenas como um chatbot textual. Ele precisa agir como uma camada inteligente entre o usuário e as funcionalidades do SaaS.

### 9.1 Funções principais do agente

O agente deve ser capaz de:

- entender solicitações do usuário;
- identificar a conta de Instagram envolvida;
- criar ideias de conteúdo;
- gerar legendas;
- sugerir hashtags;
- sugerir marcações;
- interpretar referências;
- criar posts;
- agendar posts;
- editar posts existentes;
- consultar posts agendados;
- listar calendário editorial;
- identificar conflitos de agenda;
- solicitar informações ausentes quando necessário;
- confirmar ações críticas antes de executá-las;
- publicar posts;
- explicar o que foi feito;
- manter contexto da conversa.
- buscar referencias na internet

### 9.2 Tipos de intenção que o agente deve reconhecer

O agente deve classificar as mensagens do usuário em intenções operacionais, como:

- criar conteúdo;
- gerar ideia;
- criar legenda;
- gerar hashtags;
- montar calendário;
- agendar post;
- consultar agenda;
- editar post;
- excluir post;
- duplicar post;
- adaptar conteúdo;
- publicar agora;
- cancelar agendamento;
- revisar conteúdo;
- aprovar conteúdo;
- alterar configurações de marca;
- analisar referência;
- buscar posts por período;
- buscar posts por status;
- buscar posts por conta.

### 9.3 Execução orientada a ferramentas

O agente deve possuir ferramentas internas para executar ações reais dentro da aplicação.

Exemplos de ferramentas internas:

- `create_post`;
- `update_post`;
- `schedule_post`;
- `list_scheduled_posts`;
- `get_post_details`;
- `delete_post`;
- `publish_post_now`;
- `generate_caption`;
- `generate_hashtags`;
- `analyze_reference`;
- `get_account_context`;
- `validate_post_before_publish`;
- `check_schedule_conflicts`.

Essas ferramentas não precisam ser expostas ao usuário, mas devem ser usadas internamente pelo agente para executar comandos com segurança e rastreabilidade.

---

## 10. Comportamento Esperado do Agente

O agente deve ser claro, proativo e operacional.

Ele precisa evitar respostas genéricas quando uma ação pode ser executada. Por exemplo, se o usuário pedir para agendar um post, o agente não deve apenas explicar como agendar. Ele deve coletar os dados necessários, criar o registro e confirmar o agendamento.

### 10.1 Exemplo de comportamento desejado

Usuário:

```text
Agende um post para a conta da loja na sexta às 18h falando sobre promoção de verão.
```

Agente:

```text
Perfeito. Criei um post para a conta da loja com o tema “promoção de verão” e agendei para sexta-feira às 18h.

Legenda sugerida:
A estação mais esperada chegou com ofertas especiais para você renovar o visual. Confira nossas peças de verão e aproveite as condições por tempo limitado.

Hashtags sugeridas:
#ModaVerão #Promoção #LookDoDia #Novidades #LojaDeRoupas

O post ficou salvo como rascunho agendado. Você pode revisar ou pedir alterações antes da publicação.
```

### 10.2 Quando pedir confirmação

O agente deve pedir confirmação em ações sensíveis, como:

- publicar imediatamente;
- excluir um post;
- alterar muitos posts ao mesmo tempo;
- cancelar agendamentos;
- editar um post já aprovado;
- publicar sem mídia;
- publicar conteúdo com informações incompletas;
- executar ações em várias contas simultaneamente.

### 10.3 Quando não pedir confirmação

O agente não precisa pedir confirmação para ações reversíveis ou de baixo risco, como:

- gerar ideias;
- sugerir legendas;
- sugerir hashtags;
- consultar calendário;
- listar posts;
- criar rascunho;
- alterar texto ainda não aprovado;
- mostrar opções de conteúdo.

---

## 11. Módulo de Criação de Conteúdo

A criação de conteúdo é uma das funcionalidades principais do sistema.

O usuário deve poder pedir ao agente que crie conteúdos a partir de diferentes tipos de entrada.

### 11.1 Criação por descrição textual

O usuário pode descrever o que deseja.

Exemplo:

```text
Crie um post anunciando que teremos desconto de 20% em todos os produtos neste fim de semana.
```

O agente deve gerar uma estrutura de post com:

- ideia central;
- sugestão de formato;
- legenda;
- hashtags;
- possíveis marcações;
- chamada para ação;
- sugestão de imagem ou vídeo;
- data sugerida, se aplicável.

### 11.2 Criação por referência

O usuário pode fornecer referências para inspirar o conteúdo.

Essas referências podem ser:

- descrição de uma ideia;
- link de post;
- link de vídeo;
- trend;
- roteiro de Reels;
- conteúdo de concorrente;
- campanha anterior;
- print ou imagem;
- briefing textual.

O agente deve analisar a referência e transformar em uma proposta de conteúdo adaptada à conta selecionada.

O sistema não deve simplesmente copiar uma referência. Ele deve reinterpretar a ideia, adaptar ao tom da marca e gerar um conteúdo original.

### 11.3 Criação baseada em trends

O usuário pode pedir conteúdos baseados em trends.

Exemplo:

```text
Crie um Reels baseado nessa trend, mas adaptado para uma clínica estética.
```

O agente deve considerar:

- contexto da trend;
- formato esperado;
- linguagem visual;
- tipo de áudio, se aplicável;
- nicho da conta;
- público-alvo;
- objetivo do post;
- adequação à marca.

### 11.4 Criação em lote

O usuário deve poder pedir vários posts de uma vez.

Exemplo:

```text
Crie 10 posts para o mês que vem para a conta da pizzaria.
```

O agente deve conseguir organizar os conteúdos em um calendário coerente, evitando repetição excessiva de temas.

O resultado pode conter:

- lista de ideias;
- distribuição por datas;
- formatos sugeridos;
- objetivos de cada post;
- status inicial como rascunho;
- opção de aprovação ou edição individual.

---

## 12. Tipos de Conteúdo Suportados

A aplicação deve ser preparada para trabalhar com diferentes tipos de publicação do Instagram.

### 12.1 Post de imagem única

Conteúdo composto por uma única imagem, legenda, hashtags e demais personalizações.

### 12.2 Carrossel

Conteúdo composto por múltiplas imagens ou cards.

O agente pode ajudar a estruturar:

- título do carrossel;
- número de slides;
- texto de cada slide;
- ordem dos cards;
- legenda final;
- chamada para ação.

### 12.3 Reels

Conteúdo em vídeo curto, com foco em roteiro, gancho, dinâmica visual e legenda.

O agente pode gerar:

- ideia do vídeo;
- roteiro;
- cena por cena;
- texto falado;
- texto na tela;
- legenda;
- hashtags;
- sugestão de áudio ou trend;
- CTA.

### 12.4 Stories

Conteúdos temporários, que podem envolver sequência de telas, enquetes, perguntas, links ou chamadas rápidas.

### 12.5 Conteúdo promocional

Posts focados em ofertas, lançamentos, descontos, campanhas e conversão.

### 12.6 Conteúdo institucional

Posts que reforçam posicionamento, bastidores, valores, equipe, autoridade e identidade da marca.

### 12.7 Conteúdo educativo

Posts que ensinam algo ao público e ajudam a fortalecer autoridade.

### 12.8 Conteúdo de engajamento

Posts criados para gerar comentários, compartilhamentos, respostas, salvamentos ou interação direta.

---

## 13. Personalização de Posts

Cada post deve poder ser personalizado manualmente pelo usuário ou automaticamente pelo agente.

### 13.1 Campos personalizáveis

Um post pode conter:

- título interno;
- conta vinculada;
- tipo de publicação;
- mídia;
- legenda;
- hashtags;
- marcações;
- localização;
- data de publicação;
- horário de publicação;
- status;
- briefing;
- CTA;
- objetivo do conteúdo;
- público-alvo específico;
- observações internas;
- referência utilizada;
- instruções de edição;
- primeira versão gerada pelo agente;
- versão final aprovada.

### 13.2 Legendas

O agente deve ser capaz de gerar legendas em diferentes estilos, como:

- institucional;
- comercial;
- descontraído;
- técnico;
- emocional;
- persuasivo;
- educativo;
- direto;
- premium;
- popular;
- jovem;
- minimalista.

Exemplo:

```text
Deixe essa legenda mais informal e com uma chamada para ação no final.
```

### 13.3 Hashtags

O agente deve poder gerar hashtags com base em:

- nicho da conta;
- tema do post;
- público-alvo;
- localização;
- campanha;
- palavras-chave da marca;
- histórico de hashtags usadas.

O sistema também deve permitir que a conta tenha grupos de hashtags salvos para reutilização.

### 13.4 Marcações

O sistema deve permitir marcações de:

- perfis parceiros;
- colaboradores;
- clientes;
- influenciadores;
- marcas relacionadas;
- fornecedores;
- unidades físicas.

O agente pode sugerir marcações quando fizer sentido, mas deve evitar marcar perfis sem contexto.

### 13.5 Localização

O usuário pode definir uma localização para o post, especialmente para negócios locais.

Exemplo:

```text
Adicione a localização da unidade Aldeota nesse post.
```

---

## 14. Módulo de Agendamento

O agendamento é uma das funcionalidades centrais da aplicação.

O sistema deve permitir que o usuário defina data e horário para publicação automática de posts.

### 14.1 Criação de agendamento

O usuário pode agendar um post de forma direta.

Exemplo:

```text
Agende esse post para terça-feira às 09h na conta da clínica.
```

O agente deve:

1. identificar o post;
2. identificar a conta;
3. interpretar a data e horário;
4. validar se os dados mínimos estão completos;
5. criar o agendamento;
6. confirmar ao usuário.

### 14.2 Agendamento em lote

O usuário pode pedir o agendamento de vários conteúdos.

Exemplo:

```text
Distribua esses 8 posts ao longo das próximas duas semanas.
```

O agente deve considerar:

- frequência desejada;
- melhores horários da conta;
- distribuição equilibrada;
- tipos de conteúdo;
- datas já ocupadas;
- campanhas ativas;
- possíveis conflitos.

### 14.3 Reagendamento

O usuário pode alterar data e horário de um post.

Exemplo:

```text
Mude o post de amanhã para sexta às 18h.
```

O agente deve localizar o post correto e atualizar o agendamento.

### 14.4 Cancelamento de agendamento

O usuário pode cancelar um agendamento sem excluir o post.

Exemplo:

```text
Cancele o agendamento do post de lançamento, mas mantenha ele como rascunho.
```

### 14.5 Conflitos de agendamento

O sistema deve identificar possíveis conflitos, como:

- dois posts na mesma conta no mesmo horário;
- post agendado sem mídia;
- post agendado sem legenda, se legenda for obrigatória no fluxo;
- publicação fora dos horários permitidos pela organização;
- conta desconectada;
- credenciais inválidas;
- post ainda não aprovado.

---

## 15. Calendário Editorial

A aplicação deve possuir uma visão de calendário editorial, permitindo visualizar os conteúdos planejados e agendados.

### 15.1 Visualizações possíveis

O calendário pode ter visualizações por:

- dia;
- semana;
- mês;
- conta;
- organização;
- status;
- tipo de conteúdo;
- campanha;
- responsável.

### 15.2 Consulta via agente

Além da interface visual, o agente deve conseguir consultar o calendário por conversa.

Exemplos:

```text
O que tem agendado para essa semana?
```

```text
Me mostra os posts da conta da loja para o mês de junho.
```

```text
Quais posts ainda estão como rascunho?
```

```text
Tem algum post sem legenda?
```

```text
Quantos Reels estão agendados para essa conta?
```

### 15.3 Manipulação via agente

O usuário deve poder editar o calendário conversando com o agente.

Exemplos:

```text
Mova todos os posts de segunda para terça.
```

```text
Troque os horários dos posts da próxima semana para 19h.
```

```text
Remova o post promocional de sexta.
```

---

## 16. Status dos Posts

Cada post deve possuir um status claro para controle do fluxo.

### 16.1 Status sugeridos

- `draft`: rascunho;
- `pending_review`: pendente de revisão;
- `approved`: aprovado;
- `scheduled`: agendado;
- `publishing`: em processo de publicação;
- `published`: publicado;
- `failed`: falha na publicação;
- `cancelled`: cancelado;
- `archived`: arquivado.

### 16.2 Descrição dos status

#### Rascunho

Post criado, mas ainda incompleto ou não pronto para agendamento/publicação.

#### Pendente de revisão

Post pronto para ser avaliado por um usuário ou cliente.

#### Aprovado

Post validado e liberado para agendamento ou publicação.

#### Agendado

Post possui data e horário definidos para publicação automática.

#### Em publicação

O sistema está tentando publicar o conteúdo.

#### Publicado

Post publicado com sucesso no Instagram.

#### Falha na publicação

O sistema tentou publicar, mas ocorreu algum erro.

#### Cancelado

O agendamento foi cancelado pelo usuário.

#### Arquivado

Post removido do fluxo ativo, mas mantido no histórico.

---

## 17. Módulo de Publicação

O sistema deve ser capaz de publicar posts nas contas de Instagram conectadas.

Essa publicação pode ocorrer de duas formas:

1. publicação automática no horário agendado;
2. publicação imediata quando o usuário solicitar.

### 17.1 Publicação automática

Quando chegar o horário de um post agendado, o sistema deve executar a rotina de publicação.

Fluxo esperado:

1. buscar posts agendados cujo horário chegou;
2. validar se a conta está conectada;
3. validar se a mídia está disponível;
4. validar se os campos obrigatórios estão completos;
5. enviar o conteúdo para publicação;
6. atualizar o status do post;
7. registrar o resultado;
8. notificar o usuário em caso de sucesso ou erro.

### 17.2 Publicação imediata

O usuário pode solicitar:

```text
Publique esse post agora.
```

Antes de publicar, o agente deve confirmar a ação, especialmente se o post ainda não estiver aprovado.

### 17.3 Falha na publicação

Caso uma publicação falhe, o sistema deve registrar:

- motivo da falha;
- horário da tentativa;
- conta envolvida;
- post envolvido;
- resposta da integração externa;
- possibilidade de nova tentativa;
- sugestão de correção.

O agente deve conseguir explicar a falha em linguagem clara para o usuário.

Exemplo:

```text
A publicação não foi concluída porque a mídia do post não está disponível. O conteúdo continua salvo como agendado com falha. Você pode reenviar a mídia ou alterar o post antes de tentar novamente.
```

---

## 18. Módulo de Referências

O sistema deve permitir que o usuário forneça referências para criação de conteúdo.

### 18.1 Tipos de referência

As referências podem incluir:

- texto descritivo;
- link de post;
- link de Reels;
- link de trend;
- arquivo de imagem;
- arquivo de vídeo;
- print;
- roteiro;
- campanha anterior;
- briefing;
- conteúdo de concorrente;
- ideia anotada manualmente.

### 18.2 Uso das referências

O agente deve usar as referências como inspiração, não como cópia literal.

Ele deve extrair elementos como:

- formato;
- estrutura;
- gancho;
- tom;
- dinâmica;
- tema;
- CTA;
- estilo visual;
- intenção comercial;
- tipo de narrativa.

Depois, deve adaptar esses elementos para a conta selecionada.

### 18.3 Histórico de referências

Cada post pode manter vínculo com uma ou mais referências usadas na sua criação.

Isso ajuda o usuário a entender de onde surgiu a ideia e facilita futuras edições.

---

## 19. Personalização por Marca

Cada conta de Instagram deve possuir um perfil de marca para orientar o agente.

Esse perfil serve como contexto para gerar conteúdos mais consistentes.

### 19.1 Dados do perfil de marca

O perfil de marca pode conter:

- nome da marca;
- descrição do negócio;
- nicho;
- público-alvo;
- proposta de valor;
- tom de voz;
- palavras que a marca usa;
- palavras que a marca evita;
- temas recorrentes;
- temas proibidos;
- diferenciais comerciais;
- produtos principais;
- serviços principais;
- objeções comuns do público;
- CTAs preferidos;
- hashtags recorrentes;
- referências de estilo;
- exemplos de bons posts;
- exemplos de posts que devem ser evitados.

### 19.2 Importância para o agente

Antes de gerar qualquer conteúdo, o agente deve considerar o contexto da conta.

Isso evita que todos os conteúdos fiquem genéricos e garante que cada marca tenha uma comunicação própria.

---

## 20. Fluxos Principais da Aplicação

## 20.1 Fluxo: criar um post simples

1. Usuário solicita a criação de um post.
2. Agente identifica a conta de Instagram.
3. Agente entende o tema do post.
4. Agente consulta o perfil da marca.
5. Agente gera a proposta de conteúdo.
6. Sistema cria o post como rascunho.
7. Agente apresenta o resultado ao usuário.
8. Usuário pode aprovar, editar ou agendar.

## 20.2 Fluxo: criar e agendar um post

1. Usuário solicita criação e agendamento.
2. Agente identifica conta, tema, data e horário.
3. Agente gera conteúdo.
4. Sistema valida campos obrigatórios.
5. Sistema cria o post.
6. Sistema agenda o post.
7. Agente confirma a ação.

## 20.3 Fluxo: consultar posts agendados

1. Usuário pergunta sobre posts agendados.
2. Agente identifica período, conta ou filtro desejado.
3. Sistema consulta o banco de dados.
4. Agente retorna uma lista organizada.
5. Usuário pode pedir alterações sobre os posts listados.

## 20.4 Fluxo: editar post existente

1. Usuário solicita alteração.
2. Agente identifica qual post deve ser editado.
3. Sistema busca os dados do post.
4. Agente aplica a alteração solicitada.
5. Sistema salva a nova versão.
6. Agente confirma a atualização.

## 20.5 Fluxo: publicar post agendado

1. Scheduler identifica post no horário de publicação.
2. Sistema valida dados do post.
3. Sistema envia post para a integração de publicação.
4. Sistema recebe retorno.
5. Status é atualizado.
6. Evento é registrado no histórico.
7. Usuário é notificado em caso de erro ou sucesso relevante.

---

## 21. Consultas que o Agente Deve Responder

O agente deve permitir consultas operacionais como:

```text
Quais posts estão agendados para hoje?
```

```text
Quais conteúdos ainda estão em rascunho?
```

```text
Qual é o próximo post da conta X?
```

```text
Quantos posts temos agendados para essa semana?
```

```text
Tem algum post sem mídia?
```

```text
Tem algum post sem legenda?
```

```text
Quais posts falharam na publicação?
```

```text
Me mostre todos os Reels agendados para este mês.
```

```text
Qual foi o último post publicado por essa conta?
```

```text
Quais posts ainda precisam de aprovação?
```

---

## 22. Ações que o Agente Deve Executar

O agente deve executar ações como:

- criar post;
- salvar rascunho;
- gerar legenda;
- reescrever legenda;
- gerar hashtags;
- adicionar hashtags;
- remover hashtags;
- adicionar marcações;
- remover marcações;
- adicionar localização;
- trocar data de publicação;
- trocar horário de publicação;
- agendar post;
- cancelar agendamento;
- excluir post;
- duplicar post;
- aprovar post;
- enviar para revisão;
- publicar agora;
- listar posts;
- filtrar posts;
- organizar calendário;
- criar conteúdos em lote;
- adaptar conteúdo para outra conta;
- transformar ideia em roteiro;
- transformar roteiro em legenda;
- transformar legenda em carrossel;
- transformar post em Reels.

---

## 23. Regras de Ambiguidade

O agente deve lidar bem com mensagens incompletas ou ambíguas.

### 23.1 Quando a conta não estiver clara

Se o usuário não disser qual conta deve ser usada e não houver contexto recente, o agente deve perguntar.

Exemplo:

```text
Para qual conta do Instagram você quer criar esse post?
```

### 23.2 Quando o post não estiver claro

Se o usuário disser:

```text
Muda a legenda do post de amanhã.
```

E houver mais de um post agendado para amanhã, o agente deve listar as opções e pedir seleção.

### 23.3 Quando a data estiver incompleta

Se o usuário disser:

```text
Agende para sexta.
```

O agente deve interpretar a próxima sexta-feira com base na data atual, mas pode confirmar quando houver risco de confusão.

### 23.4 Quando faltarem dados obrigatórios

Se o usuário tentar agendar um post sem mídia, legenda ou conta definida, o agente deve informar claramente o que falta.

---

## 24. Histórico e Versionamento

O sistema deve manter histórico das alterações feitas em cada post.

### 24.1 Informações do histórico

O histórico pode registrar:

- quem criou o post;
- quando foi criado;
- alterações feitas;
- versões anteriores de legenda;
- mudanças de horário;
- mudança de status;
- aprovações;
- cancelamentos;
- tentativas de publicação;
- falhas;
- publicações concluídas.

### 24.2 Benefícios

O versionamento ajuda em:

- auditoria;
- recuperação de versões anteriores;
- colaboração em equipe;
- transparência para clientes;
- análise do processo criativo.

---

## 25. Revisão e Aprovação

A aplicação pode possuir um fluxo de revisão para times e agências.

### 25.1 Fluxo sugerido

1. Agente cria o conteúdo.
2. Post fica como rascunho.
3. Usuário envia para revisão.
4. Revisor aprova ou solicita alterações.
5. Após aprovação, o post pode ser agendado ou publicado.

### 25.2 Comentários internos

Usuários podem comentar nos posts para orientar ajustes.

Exemplo:

```text
Trocar o CTA para algo menos agressivo.
```

O agente deve ser capaz de interpretar esses comentários e aplicar ajustes quando solicitado.

---

## 26. Regras de Segurança Operacional

Como o agente executa ações reais, é importante definir regras de segurança.

### 26.1 Ações que exigem confirmação

- publicar agora;
- excluir post;
- excluir vários posts;
- cancelar agendamentos em lote;
- alterar posts já aprovados;
- substituir mídia final;
- alterar conteúdo de múltiplas contas;
- desconectar conta;
- alterar permissões.

### 26.2 Ações que devem ser registradas

- criação de post;
- edição de post;
- agendamento;
- reagendamento;
- publicação;
- falha de publicação;
- aprovação;
- exclusão;
- cancelamento.

### 26.3 Prevenção de erros

O agente deve evitar:

- publicar na conta errada;
- publicar conteúdo incompleto;
- sobrescrever alterações sem aviso;
- confundir posts parecidos;
- executar ações em lote sem clareza;
- assumir datas ambíguas em contextos sensíveis.

---

## 27. Modelo de Dados Inicial

Abaixo está uma sugestão conceitual de entidades principais.

### 27.1 Organization

Representa uma empresa, agência ou workspace.

Campos possíveis:

- id;
- name;
- owner_id;
- plan;
- created_at;
- updated_at.

### 27.2 User

Representa um usuário da aplicação.

Campos possíveis:

- id;
- name;
- email;
- password_hash;
- created_at;
- updated_at.

### 27.3 OrganizationMember

Relaciona usuários a organizações.

Campos possíveis:

- id;
- organization_id;
- user_id;
- role;
- created_at.

### 27.4 InstagramAccount

Representa uma conta de Instagram conectada.

Campos possíveis:

- id;
- organization_id;
- username;
- display_name;
- profile_picture_url;
- account_external_id;
- access_token_encrypted;
- token_expires_at;
- status;
- created_at;
- updated_at.

### 27.5 BrandProfile

Representa o contexto de marca de uma conta.

Campos possíveis:

- id;
- instagram_account_id;
- brand_name;
- niche;
- target_audience;
- tone_of_voice;
- description;
- preferred_ctas;
- recurrent_hashtags;
- forbidden_terms;
- content_guidelines;
- created_at;
- updated_at.

### 27.6 Post

Representa uma unidade de conteúdo.

Campos possíveis:

- id;
- organization_id;
- instagram_account_id;
- title;
- content_type;
- caption;
- hashtags;
- mentions;
- location;
- media_urls;
- status;
- scheduled_at;
- published_at;
- created_by;
- approved_by;
- failure_reason;
- created_at;
- updated_at.

### 27.7 PostReference

Representa uma referência usada para criar um post.

Campos possíveis:

- id;
- post_id;
- type;
- url;
- text;
- file_url;
- notes;
- created_at.

### 27.8 PostVersion

Representa versões anteriores de um post.

Campos possíveis:

- id;
- post_id;
- caption;
- hashtags;
- mentions;
- media_urls;
- changed_by;
- change_reason;
- created_at.

### 27.9 AgentConversation

Representa uma conversa entre o usuário e o agente.

Campos possíveis:

- id;
- organization_id;
- user_id;
- instagram_account_id;
- title;
- created_at;
- updated_at.

### 27.10 AgentMessage

Representa mensagens da conversa.

Campos possíveis:

- id;
- conversation_id;
- role;
- content;
- tool_calls;
- created_at.

### 27.11 PublishLog

Registra tentativas de publicação.

Campos possíveis:

- id;
- post_id;
- instagram_account_id;
- status;
- external_post_id;
- error_message;
- attempted_at;
- created_at.

---

## 28. Requisitos Funcionais

### RF01 — Cadastro e login de usuários

O sistema deve permitir que usuários criem conta, façam login e acessem suas organizações.

### RF02 — Criação de organização

O sistema deve permitir a criação de um workspace ou organização.

### RF03 — Conexão de contas do Instagram

O sistema deve permitir que o usuário conecte contas de Instagram à organização.

### RF04 — Cadastro de perfil de marca

O sistema deve permitir configurar informações de marca para cada conta conectada.

### RF05 — Conversa com agente

O sistema deve disponibilizar uma interface conversacional para interação com o agente.

### RF06 — Criação de posts via agente

O agente deve conseguir criar posts a partir de comandos em linguagem natural.

### RF07 — Geração de legendas

O agente deve gerar legendas personalizadas com base no contexto da conta.

### RF08 — Geração de hashtags

O agente deve sugerir hashtags relevantes para o post.

### RF09 — Criação com referências

O agente deve conseguir criar conteúdos a partir de referências fornecidas pelo usuário.

### RF10 — Agendamento de posts

O sistema deve permitir agendar posts para data e horário específicos.

### RF11 — Consulta de posts agendados

O agente e a interface devem permitir consultar posts agendados por conta, período e status.

### RF12 — Edição de posts

O sistema deve permitir editar legenda, hashtags, marcações, mídia, conta, data e horário.

### RF13 — Publicação automática

O sistema deve publicar posts automaticamente no horário definido.

### RF14 — Publicação imediata

O sistema deve permitir publicação manual imediata, mediante confirmação.

### RF15 — Histórico de alterações

O sistema deve registrar alterações feitas nos posts.

### RF16 — Status de publicação

O sistema deve controlar status dos posts durante o ciclo de vida.

### RF17 — Falhas e retentativas

O sistema deve registrar falhas de publicação e permitir nova tentativa quando possível.

### RF18 — Calendário editorial

O sistema deve disponibilizar visualização organizada dos posts planejados e agendados.

### RF19 — Permissões de usuários

O sistema deve controlar ações permitidas por papel de usuário.

### RF20 — Aprovação de posts

O sistema deve permitir fluxo de aprovação antes do agendamento ou publicação.

---

## 29. Requisitos Não Funcionais

### 29.1 Segurança

O sistema deve proteger dados sensíveis, tokens de integração e informações das contas conectadas.

### 29.2 Escalabilidade

A arquitetura deve suportar múltiplas organizações, múltiplas contas e alto volume de posts agendados.

### 29.3 Confiabilidade

O sistema de agendamento e publicação deve ser confiável, com logs, retentativas e monitoramento.

### 29.4 Rastreabilidade

Todas as ações importantes devem ser registradas para auditoria.

### 29.5 Boa experiência conversacional

O agente deve manter contexto, evitar respostas genéricas e executar ações quando possível.

### 29.6 Separação por organização

Os dados de uma organização não podem vazar ou ser acessados por outra organização.

### 29.7 Performance

Consultas de calendário, posts e conversas devem responder rapidamente.

### 29.8 Manutenibilidade

O código deve ser organizado de forma modular, permitindo evolução do agente, integrações e regras de negócio.

---

## 30. Arquitetura Conceitual

A arquitetura pode ser dividida em camadas:

### 30.1 Frontend

Responsável pela interface do usuário.

Principais telas:

- login;
- dashboard;
- conexão de contas;
- chat com agente;
- calendário editorial;
- lista de posts;
- editor de post;
- configurações de marca;
- aprovações;
- histórico de publicação.

### 30.2 Backend

Responsável pelas regras de negócio, autenticação, permissões, banco de dados, integrações e orquestração do agente.

### 30.3 Serviço do agente

Camada responsável por interpretar mensagens, chamar ferramentas internas, gerar conteúdo e manter contexto conversacional.

### 30.4 Banco de dados

Armazena usuários, organizações, contas, posts, agendamentos, conversas, logs e configurações.

### 30.5 Storage

Armazena mídias, imagens, vídeos, arquivos de referência e assets relacionados aos posts.

### 30.6 Worker de agendamento

Serviço responsável por verificar posts que precisam ser publicados e executar a rotina de publicação.

### 30.7 Integração com Instagram

Camada responsável por autenticação, validação e publicação dos conteúdos nas contas conectadas.

---

## 31. Telas Principais

### 31.1 Dashboard

Visão geral da operação.

Pode mostrar:

- próximos posts;
- quantidade de posts agendados;
- posts pendentes de revisão;
- falhas de publicação;
- contas conectadas;
- ações rápidas.

### 31.2 Chat com agente

Tela principal para operação conversacional.

Deve permitir:

- enviar mensagens;
- anexar referências;
- selecionar conta ativa;
- visualizar ações executadas;
- confirmar ações sensíveis;
- abrir posts criados pelo agente.

### 31.3 Calendário editorial

Visualização dos posts por data.

Deve permitir:

- filtrar por conta;
- filtrar por status;
- arrastar e soltar posts para reagendar;
- abrir detalhes de um post;
- criar novo post em uma data específica.

### 31.4 Editor de post

Tela para edição manual dos dados de um post.

Deve conter:

- mídia;
- legenda;
- hashtags;
- marcações;
- localização;
- status;
- data e horário;
- comentários;
- histórico;
- botão de aprovar;
- botão de agendar;
- botão de publicar agora.

### 31.5 Configurações da conta

Tela para ajustar dados da conta e perfil de marca.

---

## 32. MVP Sugerido

Para uma primeira versão, o ideal é focar em um MVP enxuto, mas funcional.

### 32.1 Funcionalidades essenciais do MVP

- cadastro de usuário;
- criação de organização;
- conexão ou cadastro inicial de contas de Instagram;
- perfil de marca por conta;
- chat com agente;
- criação de posts por texto;
- geração de legenda;
- geração de hashtags;
- criação de rascunhos;
- agendamento de posts;
- listagem de posts agendados;
- edição básica de posts;
- calendário simples;
- worker de publicação;
- logs de publicação.

### 32.2 Funcionalidades que podem ficar para depois

- aprovação por cliente;
- comentários internos;
- métricas avançadas;
- análise de performance;
- biblioteca de assets;
- criação avançada por vídeo;
- análise automática de trends;
- colaboração em tempo real;
- templates de carrossel;
- automações recorrentes;
- relatórios para clientes.

---

## 33. Exemplo de Jornada do Usuário

### Cenário

Um social media gerencia três contas:

- uma loja de roupas;
- uma pizzaria;
- uma clínica estética.

Ele entra na plataforma e conversa com o agente.

### Etapa 1 — Solicitação

```text
Crie 3 posts para a próxima semana para a conta da pizzaria. Quero um post promocional, um de bastidores e um de engajamento.
```

### Etapa 2 — Interpretação do agente

O agente identifica:

- conta: pizzaria;
- quantidade: 3 posts;
- período: próxima semana;
- temas: promoção, bastidores e engajamento;
- necessidade: criar e sugerir distribuição.

### Etapa 3 — Geração

O agente cria os três posts com legendas, hashtags e sugestões de formato.

### Etapa 4 — Agendamento

O agente sugere datas e horários.

Exemplo:

- segunda-feira às 18h: post promocional;
- quarta-feira às 12h: bastidores;
- sexta-feira às 19h: engajamento.

### Etapa 5 — Confirmação

O usuário aprova.

### Etapa 6 — Persistência

O sistema salva os posts no banco e agenda as publicações.

### Etapa 7 — Publicação

Nos horários definidos, o worker publica os posts automaticamente.

---

## 34. Diretriz Geral do Produto

A aplicação deve ser construída com foco em operação real, não apenas geração de texto.

O agente precisa ser capaz de agir dentro do sistema. Isso significa que cada resposta deve estar conectada a uma possível ação, consulta ou atualização de dados.

O SaaS deve entregar a sensação de que o usuário possui um assistente de social media disponível para operar contas de Instagram de forma organizada, inteligente e consistente.

O produto deve combinar:

- inteligência artificial;
- gestão de conteúdo;
- automação de publicação;
- organização editorial;
- personalização por marca;
- interface conversacional;
- controle operacional.

---

## 35. Definição Resumida do Produto

Este SaaS é uma plataforma de gestão de conteúdo para Instagram baseada em um agente conversacional. Ele permite conectar múltiplas contas, criar conteúdos com IA, personalizar posts, utilizar referências, gerar legendas e hashtags, agendar publicações, consultar calendário editorial, editar conteúdos existentes e publicar automaticamente no Instagram.

Cada conteúdo criado dentro da plataforma é tratado como um post, com status, conta associada, personalizações, mídia, histórico e data de publicação. O agente atua como a principal interface de comando, entendendo solicitações em linguagem natural e executando ações reais dentro do sistema.

O objetivo é transformar o processo de social media em uma experiência mais fluida, produtiva e automatizada, permitindo que usuários gerenciem múltiplas contas de Instagram com menos esforço manual e maior consistência estratégica.
