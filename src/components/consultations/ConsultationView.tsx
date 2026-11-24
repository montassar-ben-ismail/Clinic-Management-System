import { VITAL_FIELDS, bmi, type ConsultationContent } from "@/lib/consultation-content";

function Block({ title, children }: { title: string; children: React.ReactNode }) {
    return (
        <div>
            <h3 className="mb-1.5 text-sm font-semibold text-muted">{title}</h3>
            {children}
        </div>
    );
}

const Empty = () => <p className="text-sm text-muted">Non renseigné</p>;

//affichage en lecture seule du contenu clinique (le texte est échappé par React)
export default function ConsultationView({ content }: { content: ConsultationContent }) {
    const vitals = VITAL_FIELDS.filter((f) => content.vitals[f.key] !== null);
    const imc = bmi(content);

    return (
        <div className="flex flex-col gap-6">
            <Block title="Motif de consultation">
                {content.reason ? <p className="whitespace-pre-wrap text-sm">{content.reason}</p> : <Empty />}
            </Block>

            <Block title="Constantes">
                {vitals.length === 0 ? <Empty /> : (
                    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                        {vitals.map((f) => (
                            <div key={f.key} className="rounded-control border border-border bg-surface-muted px-3 py-2">
                                <dt className="text-xs text-muted">{f.label}</dt>
                                <dd className="text-sm font-semibold">{content.vitals[f.key]} {f.unit}</dd>
                            </div>
                        ))}
                        {imc !== null && (
                            <div className="rounded-control border border-border bg-surface-muted px-3 py-2">
                                <dt className="text-xs text-muted">IMC</dt>
                                <dd className="text-sm font-semibold">{imc} kg/m²</dd>
                            </div>
                        )}
                    </dl>
                )}
            </Block>

            <Block title="Observations / examen clinique">
                {content.observations ? <p className="whitespace-pre-wrap text-sm">{content.observations}</p> : <Empty />}
            </Block>

            <Block title="Actes réalisés">
                {content.services.length === 0 ? <Empty /> : (
                    <ul className="list-disc pl-5 text-sm">{content.services.map((s, i) => <li key={i}>{s}</li>)}</ul>
                )}
            </Block>

            {content.customFields.length > 0 && (
                <Block title="Champs spécifiques">
                    <dl className="grid gap-2 text-sm sm:grid-cols-[14rem_1fr]">
                        {content.customFields.map((f, i) => (
                            <div key={i} className="contents">
                                <dt className="text-muted">{f.label}</dt>
                                <dd>{f.value || "—"}</dd>
                            </div>
                        ))}
                    </dl>
                </Block>
            )}

            <Block title="Plan de suivi / conduite à tenir">
                {content.followUp ? <p className="whitespace-pre-wrap text-sm">{content.followUp}</p> : <Empty />}
            </Block>
        </div>
    );
}
