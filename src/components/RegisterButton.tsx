"use client";
import {useRouter} from "next/navigation";

export default function RegisterButton(){
    
        const router=useRouter();
        
    return(
        <button
            type="button"
            onClick={()=>{
                router.push("/register");
            }}
            className="rounded bg-red-600 px-4 py-2 text-white disabled:opacity-50"
        >Crier un compte</button>
    );
}