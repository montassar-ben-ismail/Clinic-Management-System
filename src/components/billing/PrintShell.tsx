import Link from "next/link";
import PrintButton from "@/components/consultations/PrintButton";

type PrintShellProps = {
    backHref: string;
    clinic: { name: string; specialty: string; address: string; phone: string; taxId: string | null; invoiceFooter: string | null } | null;
    //libellé du document, ex. « FACTURE », « PROFORMA », « REÇU DE PAIEMENT »
    title: string;
    number: string;
    dateLabel: string;
    //bandeau (ex. « ANNULÉ ») affiché en évidence sur le document
    banner?: string;
    children: React.ReactNode;
};

//mise en page commune des documents imprimables (A4, fond blanc, barre d'outils masquée à l'impression)
export default function PrintShell({ backHref, clinic, title, number, dateLabel, banner, children }: PrintShellProps) {
    return (
        <div className="min-h-screen bg-white text-black">
            <style>{"@page { size: A4; margin: 16mm; }"}</style>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-200 bg-neutral-50 px-6 py-3 print:hidden">
                <Link href={backHref} className="text-sm font-medium text-brand-700 hover:underline">← Retour</Link>
                <PrintButton />
            </div>

            <article className="mx-auto flex max-w-[210mm] flex-col gap-5 px-8 py-8 print:max-w-none print:px-0 print:py-0">
                <header className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-neutral-800 pb-4">
                    <div>
                        <p className="text-lg font-bold">{clinic?.name}</p>
                        <p className="text-sm text-neutral-700">{clinic?.specialty}</p>
                        <p className="text-sm text-neutral-700">{clinic?.address}</p>
                        {clinic?.phone && <p className="text-sm text-neutral-700">Tél. : {clinic.phone}</p>}
                        {clinic?.taxId && <p className="text-sm text-neutral-700">Matricule fiscal : {clinic.taxId}</p>}
                    </div>
                    <div className="text-right">
                        <p className="text-xl font-bold uppercase tracking-wide">{title}</p>
                        <p className="font-mono text-sm">{number}</p>
                        <p className="text-sm text-neutral-700">{dateLabel}</p>
                    </div>
                </header>

                {banner && (
                    <p className="rounded border-2 border-red-700 px-3 py-2 text-center text-lg font-bold uppercase tracking-widest text-red-700">{banner}</p>
                )}

                {children}

                {(clinic?.invoiceFooter) && (
                    <footer className="mt-4 whitespace-pre-wrap border-t border-neutral-300 pt-3 text-xs text-neutral-700">{clinic.invoiceFooter}</footer>
                )}
            </article>
        </div>
    );
}
