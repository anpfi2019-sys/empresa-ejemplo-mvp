import type { Metadata } from 'next'
import './globals.css'
import Sidebar from '@/components/layout/Sidebar'

export const metadata: Metadata = {
  title: 'Ejemplo MVP · Panel Financiero',
  description: 'Demo ficticia de control financiero para empresas de servicios',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es">
      <body className="flex h-screen overflow-hidden bg-slate-50">
        <Sidebar />
        <main className="min-w-0 flex-1 overflow-x-hidden overflow-y-auto pt-14 md:pt-0">
          {children}
        </main>
      </body>
    </html>
  )
}
