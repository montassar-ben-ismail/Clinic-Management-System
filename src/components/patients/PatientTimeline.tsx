import type { TimelineEvent, TimelineKind } from "@/lib/patient-timeline";

const KIND_LABEL: Record<TimelineKind, string> = {
    record: "Fiche",
    appointment: "Rendez-vous",
    consultation: "Consultation",
    invoice: "Facture",
    payment: "Paiement",
};

export default function PatientTimeline({ events }: { events: TimelineEvent[] }) {
    return (
        <div>
            {events.length === 0 ? (
                <p className="text-sm text-muted">Aucun événement pour le moment.</p>
            ) : (
                <ol className="relative flex flex-col gap-4 border-l border-border pl-5">
                    {events.map((event) => (
                        <li key={event.id} className="relative">
                            <span className="absolute -left-[1.6rem] top-1.5 h-2.5 w-2.5 rounded-full bg-brand-500" aria-hidden="true" />
                            <p className="text-sm font-medium">{event.title}</p>
                            <p className="text-xs text-muted">
                                {KIND_LABEL[event.kind]} · {event.date.toLocaleString("fr-FR")}
                            </p>
                        </li>
                    ))}
                </ol>
            )}
            <p className="mt-5 text-xs text-muted">
                Les consultations, factures et paiements apparaîtront ici dès que ces modules seront disponibles.
            </p>
        </div>
    );
}
