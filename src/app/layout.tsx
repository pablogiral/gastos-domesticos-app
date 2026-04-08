import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Gastos Domésticos",
  description: "Control sencillo de ingresos y gastos del hogar",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es">
      <body>{children}</body>
    </html>
  );
}
