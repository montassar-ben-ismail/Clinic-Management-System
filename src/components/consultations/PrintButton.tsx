"use client";

//ouvre la boîte d'impression du navigateur (« Enregistrer au format PDF » y figure)
export default function PrintButton() {
    return (
        <button type="button" onClick={() => window.print()}
            className="bg-brand-gradient rounded-control px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:brightness-105">
            Imprimer / Enregistrer en PDF
        </button>
    );
}
