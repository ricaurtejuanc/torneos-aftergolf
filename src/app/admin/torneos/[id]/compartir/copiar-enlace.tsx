"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";

export function CopiarTexto({ texto, etiqueta }: { texto: string; etiqueta: string }) {
  const [copiado, setCopiado] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        await navigator.clipboard.writeText(texto);
        setCopiado(true);
        setTimeout(() => setCopiado(false), 2000);
      }}
      className="inline-flex items-center gap-1.5 rounded-full border border-ajag-verde-700 px-4 py-2 text-sm font-medium text-ajag-verde-700 transition hover:bg-ajag-verde-50"
    >
      {copiado ? <Check size={15} /> : <Copy size={15} />}
      {copiado ? "Copiado" : etiqueta}
    </button>
  );
}
