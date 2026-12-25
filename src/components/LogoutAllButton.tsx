"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import Button from "@/components/ui/Button";

//déconnecte l'utilisateur de tous ses appareils (y compris celui-ci)
export default function LogoutAllButton(){
    const router=useRouter();
    const [loading,setLoading]=useState(false);

    async function handleLogoutAll(){
        if(!window.confirm("Se déconnecter de tous les appareils ?")){
            return;
        }
        setLoading(true);
        const response=await fetch("/api/auth/logout-all",{method:"POST"});
        setLoading(false);
        if(!response.ok){
            return;
        }
        router.push("/login");
        router.refresh();
    }
    return(
        <Button variant="secondary" onClick={handleLogoutAll} disabled={loading}>
            {loading?"Déconnexion...":"Déconnecter tous les appareils"}
        </Button>
    );
}
