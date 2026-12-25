import { redirect } from "next/navigation";
import AppShell from "@/components/AppShell";
import ObesityFormSimple from "@/components/ObesityPredictionForm";
import { getCurrentUser } from "@/lib/session";

export const instant=false;

export default async function ObesityPredictionPage(){
    //page réservée aux utilisateurs connectés (le proxy ne vérifie que la signature du jeton)
    const user=await getCurrentUser();
    if(!user){
        redirect("/login");
    }
    return (
        <AppShell user={user} active="dashboard">
            <ObesityFormSimple/>
        </AppShell>
    );
}
