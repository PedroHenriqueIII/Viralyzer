import {
  BarChart3,
  CalendarClock,
  CheckCircle2,
  Clock3,
  Image,
  MessageSquare,
  Settings2,
  Sparkles,
} from "lucide-react"

export const navigation = [
  { id: "dashboard", label: "Dashboard", icon: BarChart3 },
  { id: "agent", label: "Agente", icon: MessageSquare },
  { id: "calendar", label: "Calendario", icon: CalendarClock },
  { id: "posts", label: "Posts", icon: Image },
  { id: "settings", label: "Marca", icon: Settings2 },
]

export const kpis = [
  { label: "Agendados", value: "18", change: "+6 esta semana", icon: CalendarClock },
  { label: "Pendentes", value: "7", change: "3 aguardam cliente", icon: Clock3 },
  { label: "Aprovados", value: "24", change: "91% no prazo", icon: CheckCircle2 },
  { label: "Criados por IA", value: "42", change: "12 roteiros novos", icon: Sparkles },
]

export const posts = [
  {
    id: "post-101",
    title: "Promocao de verao",
    account: "@lojaaurora",
    type: "Imagem",
    status: "Agendado",
    date: "Sex, 18:00",
    caption: "A vitrine de verao chegou com pecas leves, cores vivas e condicoes especiais.",
    image:
      "https://images.unsplash.com/photo-1483985988355-763728e1935b?auto=format&fit=crop&w=900&q=80",
  },
  {
    id: "post-102",
    title: "Bastidores da cozinha",
    account: "@pizzadoponto",
    type: "Reels",
    status: "Revisao",
    date: "Qua, 12:30",
    caption: "O forno aceso, a massa abrindo e aquele queijo puxando no ponto certo.",
    image:
      "https://images.unsplash.com/photo-1513104890138-7c749659a591?auto=format&fit=crop&w=900&q=80",
  },
  {
    id: "post-103",
    title: "Mito ou verdade",
    account: "@clinicaviva",
    type: "Carrossel",
    status: "Rascunho",
    date: "Sem data",
    caption: "Um carrossel educativo para responder duvidas frequentes sobre skincare.",
    image:
      "https://images.unsplash.com/photo-1570172619644-dfd03ed5d881?auto=format&fit=crop&w=900&q=80",
  },
]

export const calendarItems = [
  { day: "Seg", time: "09:00", label: "Post educativo", status: "Aprovado" },
  { day: "Ter", time: "18:00", label: "Oferta relampago", status: "Agendado" },
  { day: "Qua", time: "12:30", label: "Bastidores", status: "Revisao" },
  { day: "Qui", time: "17:00", label: "Prova social", status: "Rascunho" },
  { day: "Sex", time: "18:00", label: "Promocao de verao", status: "Agendado" },
]

export const messages = [
  {
    role: "assistant",
    text: "O perfil da @lojaaurora esta carregado. Posso criar rascunhos, ajustar legenda, consultar agenda ou preparar uma semana de conteudo.",
  },
  {
    role: "user",
    text: "Crie um post para sexta as 18h sobre promocao de verao.",
  },
  {
    role: "assistant",
    text: "Criei um rascunho agendado para sexta as 18h com legenda comercial leve e CTA para conferir a colecao.",
  },
]
