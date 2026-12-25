"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import Button from "@/components/ui/Button";

export default function LogoutButton(){
    const router=useRouter();
    const [loading,setLoading] = useState(false);

    async function handleLogout(){
        setLoading(true);
        const response=await fetch("/api/auth/logout",{method:"POST"});
        if (!response.ok){
            setLoading(false);
            return;
        }
        setLoading(false);
        router.push("/login");
        router.refresh();
    }
    return(
        <Button variant="danger" onClick={handleLogout} disabled={loading}>
            {loading?"Déconnexion...":"Se déconnecter"}
        </Button>
    );
}
