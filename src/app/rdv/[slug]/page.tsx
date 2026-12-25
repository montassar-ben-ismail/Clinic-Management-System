import { notFound } from "next/navigation";
import PublicBookingForm from "@/components/agenda/PublicBookingForm";
import { Logo } from "@/components/ui/AuthShell";
import { getPublicClinic, getPublicOptions } from "@/lib/public-booking";
import { addDaysStr, todayIn } from "@/lib/tz";

export const instant=false;

//PAGE PUBLIQUE de réservation (aucun compte requis). Un cabinet inexistant ou
//dont la réservation est désactivée donne la même page « introuvable ».
export default async function PublicBookingPage(props:PageProps<"/rdv/[slug]">){
    const { slug }=await props.params;
    const clinic=await getPublicClinic(slug);
    if(!clinic){
        notFound();
    }
    const { practitioners, types }=await getPublicOptions(clinic.id);
    const today=todayIn(clinic.timezone);
    //premier jour réservable : tient compte du délai minimum (en jours entiers, arrondi au supérieur)
    const minDate=addDaysStr(today,Math.floor(clinic.bookingMinNoticeHours/24));
    const maxDate=addDaysStr(today,clinic.bookingHorizonDays);

    return(
        <main className="bg-aurora min-h-screen px-4 py-10">
            <div className="mx-auto w-full max-w-xl">
                <div className="mb-6 flex items-center justify-center gap-3">
                    <Logo />
                    <span className="text-xl font-semibold tracking-tight">{clinic.name}</span>
                </div>
                <section className="rounded-card border border-border bg-surface p-7 shadow-card sm:p-8">
                    <h1 className="text-2xl font-bold tracking-tight">Prendre rendez-vous</h1>
                    <p className="mt-1.5 text-sm text-muted">
                        {clinic.specialty} · {clinic.address}{clinic.phone ? ` · ${clinic.phone}` : ""}
                    </p>
                    <div className="mt-6">
                        {practitioners.length===0 || types.length===0 ? (
                            <p className="text-sm text-muted">
                                La réservation en ligne n&apos;est pas disponible pour le moment.
                                {clinic.phone ? ` Appelez le ${clinic.phone}.` : ""}
                            </p>
                        ) : (
                            <PublicBookingForm
                                slug={slug}
                                clinicName={clinic.name}
                                clinicPhone={clinic.phone}
                                practitioners={practitioners}
                                types={types}
                                minDate={minDate}
                                maxDate={maxDate}
                            />
                        )}
                    </div>
                </section>
                <p className="mt-4 text-center text-xs text-muted">
                    En cas d&apos;urgence, n&apos;utilisez pas ce formulaire : appelez le cabinet ou les services d&apos;urgence.
                </p>
            </div>
        </main>
    );
}
