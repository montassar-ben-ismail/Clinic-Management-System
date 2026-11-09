import { redirect } from "next/navigation";
import LogoutButton from "@/components/LogoutButton";
import RegisterButton from "@/components/RegisterButton";
import { getSession } from "@/lib/session";

export const instant=false;

export default async function DashboardPage(){
    const session=await getSession();

    if(!session){
        redirect("/login");
    }
    return(
        <main className="flex min-h-screen flex-col items-center justify-center gap-6 p-8">
            <h1 className="text-3xl font-bold">Dashboard</h1>
            <p> Bienvenue dans notre espace personnel. </p>
            <LogoutButton/>
            <RegisterButton/>

        </main>
    );
}