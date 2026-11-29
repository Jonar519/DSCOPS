"use client";

import { Button } from "@/components/ui/Button";

/** Frontera de error de la app: evita la pantalla en blanco ante un fallo de render. */
export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="grid min-h-dvh place-items-center px-5 text-center">
      <div className="max-w-sm">
        <p className="font-mono text-sm text-fail">error</p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">Algo salió mal</h1>
        <p className="mt-2 text-pencil">Ocurrió un error inesperado en esta página.</p>
        <Button variant="primary" onClick={reset} className="mt-6">
          Reintentar
        </Button>
      </div>
    </main>
  );
}
