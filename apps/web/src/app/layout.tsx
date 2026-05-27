import type { Metadata } from "next"
import "./globals.css"

export const metadata: Metadata = {
  title: "Viralyzer",
  description: "Gestao de conteudo para Instagram com agente operacional.",
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  )
}
