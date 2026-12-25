import { redirect } from "next/navigation";
import AppShell from "@/components/AppShell";
import IndicatorFilters from "@/components/indicateurs/IndicatorFilters";
import RevenueChart from "@/components/indicateurs/RevenueChart";
import { getCurrentUser } from "@/lib/session";
import { can } from "@/lib/permissions";
import { getClinicTimezone, listPractitioners } from "@/lib/appointments";
import { todayIn } from "@/lib/tz";
import { resolvePeriod, periodSummary, PERIOD_LABELS } from "@/lib/periods";
import { getIndicators } from "@/lib/indicators";
import { formatMoney } from "@/lib/money";
import { STATUS_LABELS, type StatusName } from "@/lib/scheduling-core";
import { PAYMENT_METHOD_LABELS } from "@/lib/billing-validations";

export const instant=false;

function first(value:string|string[]|undefined){
    return Array.isArray(value) ? value[0] : value;
}

const pct=(value:number|null)=>value===null ? "—" : `${value.toLocaleString("fr-FR",{minimumFractionDigits:1,maximumFractionDigits:1})} %`;

function Tile({label,value,hint}:{label:string;value:string;hint?:string}){
    return(
        <div className="rounded-card border border-border bg-surface p-5 shadow-card">
            <p className="text-sm text-muted">{label}</p>
            <p className="mt-1 text-2xl font-bold tracking-tight">{value}</p>
            {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
        </div>
    );
}

export default async function IndicatorsPage(props:PageProps<"/indicateurs">){
    const user=await getCurrentUser();
    if(!user){
        redirect("/login");
    }
    if(!user.role || !user.clinicId){
        redirect("/dashboard");
    }
    const role=user.role;
    const showAppointments=can(role,"appointments","read");
    const showFinance=can(role,"billing","read");
    if(!showAppointments && !showFinance){
        redirect("/dashboard");
    }
    const showNotes=can(role,"consultations","read");

    const [timezone,practitioners]=await Promise.all([getClinicTimezone(user.clinicId),listPractitioners(user.clinicId)]);
    const sp=await props.searchParams;
    const today=todayIn(timezone);
    const period=resolvePeriod({periode:first(sp.periode),du:first(sp.du),au:first(sp.au)},today);
    //un identifiant inconnu (ou d'un autre cabinet) est ignoré : « tous les praticiens »
    const wanted=first(sp.praticien);
    const practitioner=practitioners.find((p)=>p.id===wanted) ?? null;

    const data=await getIndicators({
        clinicId:user.clinicId,timezone,from:period.from,to:period.to,today,
        practitionerId:practitioner?.id ?? null,
        include:{appointments:showAppointments,finance:showFinance,consultations:showNotes},
        actor:{id:user.id,role},
    });
    const A=data.appointments;
    const F=data.finance;

    return(
        <AppShell user={user} active="indicateurs">
            <div className="flex flex-col gap-6">
                <div>
                    <h1 className="text-3xl font-bold tracking-tight">Indicateurs</h1>
                    <p className="mt-1.5 text-muted">
                        {PERIOD_LABELS[period.key]} : {periodSummary(period.from,period.to)} · {practitioner ? practitioner.name : "tous les praticiens"}
                    </p>
                </div>

                <IndicatorFilters
                    key={`${period.key}-${period.from}-${period.to}`}
                    period={period.key} from={period.from} to={period.to}
                    practitionerId={practitioner?.id ?? ""} practitioners={practitioners.map((p)=>({id:p.id,name:p.name}))}
                />
                {period.notice && <p role="status" className="rounded-control border border-border bg-surface-muted px-4 py-3 text-sm">{period.notice}</p>}

                {A && (
                    <section aria-labelledby="ind-appts" className="flex flex-col gap-3">
                        <h2 id="ind-appts" className="text-lg font-semibold">Activité</h2>
                        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                            <Tile label="Rendez-vous" value={String(A.total)} hint={A.onlineRequests>0 ? `dont ${A.onlineRequests} pris en ligne` : undefined}/>
                            {data.signedConsultations!==null && <Tile label="Comptes rendus signés" value={String(data.signedConsultations)} hint={role==="ADMIN" ? "Uniquement les vôtres" : undefined}/>}
                            <Tile label="Taux d'absence" value={pct(A.noShowRatePercent)} hint={`${A.byStatus.NO_SHOW} absent(s) ÷ (terminés + absents)`}/>
                            <Tile label="Taux d'annulation" value={pct(A.cancellationRatePercent)} hint={`${A.byStatus.CANCELLED} annulé(s) ÷ tous les rendez-vous`}/>
                        </div>
                        <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted">
                            {(Object.keys(STATUS_LABELS) as StatusName[]).map((s)=>(
                                <li key={s}>{STATUS_LABELS[s]} : <strong className="font-semibold text-foreground">{A.byStatus[s]}</strong></li>
                            ))}
                        </ul>
                        <p className="text-xs text-muted">Un rendez-vous est compté dans la période de son heure de début, en heure locale du cabinet.</p>
                    </section>
                )}

                {F && (
                    <section aria-labelledby="ind-fin" className="flex flex-col gap-3">
                        <h2 id="ind-fin" className="text-lg font-semibold">Finances</h2>
                        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                            <Tile label="Facturé" value={formatMoney(F.invoicedMinor)} hint={`${F.invoicedCount} facture(s) émise(s) · dont TVA ${formatMoney(F.taxMinor)}`}/>
                            <Tile label="Encaissé (net)" value={formatMoney(F.collectedNetMinor)} hint={`${formatMoney(F.paymentsMinor)} de paiements − ${formatMoney(F.refundsMinor)} remboursés`}/>
                            <Tile label="Reste à encaisser" value={formatMoney(F.outstandingMinor)} hint={`${F.unpaidCount} facture(s) · dont ${formatMoney(F.overdueMinor)} en retard · à ce jour`}/>
                        </div>

                        <div className="rounded-card border border-border bg-surface p-6 shadow-card">
                            <h3 className="mb-3 font-semibold">Facturé et encaissé par {F.granularity==="day" ? "jour" : "mois"}</h3>
                            <RevenueChart series={F.series} granularity={F.granularity}/>
                        </div>

                        <div className="rounded-card border border-border bg-surface p-6 shadow-card">
                            <h3 className="mb-3 font-semibold">Encaissements par moyen de paiement</h3>
                            {F.byMethod.length===0 ? (
                                <p className="text-sm text-muted">Aucun paiement sur cette période.</p>
                            ) : (
                                <table className="w-full text-sm">
                                    <thead className="text-left text-muted">
                                        <tr><th className="py-1 font-medium">Moyen</th><th className="py-1 text-right font-medium">Paiements</th><th className="py-1 text-right font-medium">Remboursés</th><th className="py-1 text-right font-medium">Net</th></tr>
                                    </thead>
                                    <tbody>
                                        {F.byMethod.map((m)=>(
                                            <tr key={m.method} className="border-t border-border">
                                                <td className="py-1.5">{PAYMENT_METHOD_LABELS[m.method as keyof typeof PAYMENT_METHOD_LABELS] ?? m.method}</td>
                                                <td className="py-1.5 text-right tabular-nums">{formatMoney(m.paymentsMinor)}</td>
                                                <td className="py-1.5 text-right tabular-nums">{formatMoney(m.refundsMinor)}</td>
                                                <td className="py-1.5 text-right font-semibold tabular-nums">{formatMoney(m.netMinor)}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            )}
                        </div>

                        <p className="text-xs text-muted">
                            Facturé = factures émises (hors annulées et proformas) à leur date d&apos;émission. Encaissé = paiements − remboursements à leur date. Le reste à encaisser est le solde de toutes les factures émises à ce jour, quelle que soit la période.
                            {practitioner && " Avec un praticien choisi, seuls les documents rattachés à un de ses rendez-vous sont comptés."}
                        </p>
                    </section>
                )}
            </div>
        </AppShell>
    );
}
