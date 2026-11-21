"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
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
        <button 
            type="button" 
            onClick={handleLogout} 
            disabled={loading} 
            className="rounded bg-red-600 px-4 py-2 text-white disabled:opacity-50"
        >
            {loading?"Déconnexion...":" Se déconnecter"}
        </button>
    );
}