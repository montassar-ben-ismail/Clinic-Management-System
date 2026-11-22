"use client";

import React, { useState } from 'react';

type Prediction={
    prediction:string;
    predictionFr:string;
    confidence:number;
    probabilities:{label:string;labelFr:string;probability:number}[];
    model:{name:string;version:string};
};

export default function ObesityFormSimple(){
    const [form,setForm]=useState({
        Age:"",
        FCVC:2,
        NCP:3,
        CH2O:2,
        FAF:1,
        TUE:1,
        Gender:"Female",
        family_history_with_overweight:"yes",
        FAVC:"yes",
        CAEC:"Sometimes",
        SMOKE:"no",
        SCC:"no",
        CALC:"Sometimes",
        MTRANS:"Walking",
    });
    const [result,setResult]=useState<Prediction | null>(null);
    const [error,setError]=useState("");
    const [loading,setLoading]=useState(false);

    function handleChange(e:React.ChangeEvent<HTMLInputElement|HTMLSelectElement>){
        setForm({...form,[e.target.name]:e.target.value});

    }
    async function handleSubmit(e:React.FormEvent){
        e.preventDefault();
        setLoading(true);
        setError("");
        setResult(null);

        const payload={
            ...form,
            Age: Number(form.Age),
            FCVC: Number(form.FCVC),
            NCP: Number(form.NCP),
            CH2O: Number(form.CH2O),
            FAF: Number(form.FAF),
            TUE: Number(form.TUE),
        };
        try{
            const response = await fetch("/api/obesity/predict", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
            });

            const data= await response.json();
            if(!response.ok){
                setError(
                    data.error??(Array.isArray(data.detail) ? data.detail[0]?.msg : data.detail) ?? "Erreur lors de la prédiction"
                );
            }else{
                setResult(data);
            }
        }catch{
            setError("Impossible de contacter le serveur");

        }finally{
            setLoading(false);
        }
    }

    return (
        <div className='min-h-screen bg-slate-100 p-6'>
            <div className='mx-auto max-w-3xl rounded-xl border border-slate-200 bg-white p-6 shadow-sm'>
                <h1 className='mb-4 text-xl font-bold'>Formulaire ML</h1>
                <form onSubmit={handleSubmit} className='space-y-3'>
                    <div>
                        <label className='mb-1 block text-sm font-medium'>Sexe
                            <select name="Gender" value={form.Gender} onChange={handleChange} className='w-full rounded border p-2' required >
                                <option value="Female">Femme</option>
                                <option value="Male">Homme</option>
                            </select>
                        </label>
                    </div>

                    <div>
                        <label className='mb-1 block text-sm font-medium'>Age</label>
                        <input name="Age" value={form.Age} onChange={handleChange} min="14" max="100" placeholder='Age' type="number" className='w-full rounded border p-2' required/>
                    </div>

                    <div>
                        <label className="mb-1 block text-sm font-medium">antécédents familiaux de surpoids</label>
                        <select name="family_history_with_overweight" value={form.family_history_with_overweight} onChange={handleChange} className='w-full rounded border p-2'>
                            <option value="yes">Yes</option>
                            <option value="no">No</option>
                        </select>
                    </div>

                    <div>
                        <label className="mb-1 block text-sm font-medium">consommation fréquente d&apos;aliment riche en calories</label>
                        <select name="FAVC" value={form.FAVC} onChange={handleChange} className='w-full rounded border p-2'>
                            <option value="yes">Yes</option>
                            <option value="no">No</option>
                        </select>
                    </div>

                    <div>
                        <label className='mb-1 block text-sm font-medium'>fréquence de consommation des légumes</label>
                        <select name="FCVC" value={form.FCVC} onChange={handleChange} className='w-full rounded border p-2'>
                            <option value="1">jamais</option>
                            <option value="2">parfois</option>
                            <option value="3">toujours</option>
                        </select>
                    </div>

                    <div>
                        <label className="mb-1 block text-sm font-medium">nombre des repas principaux par jour</label>
                        <select name="NCP" value={form.NCP} onChange={handleChange} className='w-full rounded border p-2' >
                            <option value="1"> un seul </option>
                            <option value="2">deux repas</option>
                            <option value="3">3 repas</option>
                            <option value="4">4 repas</option>
                        </select>
                    </div>

                    <div>
                        <label className="mb-1 block text-sm font-medium">consommation d&apos;aliments entre les repas</label>
                        <select name="CAEC" value={form.CAEC} onChange={handleChange}  className="w-full rounded border p-2">
                            <option value="no">non</option>
                            <option value="Sometimes">parfois</option>
                            <option value="Frequently">fréquemment</option>
                            <option value="Always">toujours </option>
                        </select>
                    </div>

                    <div>
                        <label className="mb-1 block text-sm font-medium">consommation quotidienne de l&apos;eau</label>
                            <select name="CH2O" value={form.CH2O} onChange={handleChange} className="w-full rounded border p-2">
                                <option value="1">moins de 1 litre</option>
                                <option value="2">entre 1 et 2 litres</option>
                                <option value="3">plus de 2 litres</option>
                            </select>
                    </div>

                    <div>
                        <label className="mb-1 block text-sm font-medium">fréquence de consommation d&apos;alcool</label>
                        <select name="CALC" value={form.CALC} onChange={handleChange} className='w-full rounded border p-2'>
                            <option value="no">no</option>
                            <option value="Sometimes">parfois</option>
                            <option value="Frequently">fréquemment</option>
                            <option value="Always">toujours</option>
                        </select>
                    </div>

                    <div>
                        <label className="mb-1 block text-sm font-medium">est ce que vous fumer</label>
                        <select name="SMOKE" value={form.SMOKE} onChange={handleChange} className='w-full rounded border p-2'>
                            <option value="yes">Yes</option>
                            <option value="no">No</option>
                        </select>
                    </div>

                    <div>
                        <label className="mb-1 block text-sm font-medium">est ce que vous surveillez vos besoin et consommation caloriques?</label>
                        <select name="SCC" value={form.SCC} onChange={handleChange} className='w-full rounded border p-2'>
                            <option value="yes">Yes</option>
                            <option value="no">No</option>
                        </select>
                    </div>

                    <div>
                        <label className="mb-1 block text-sm font-medium">fréquence d&apos;activité physique</label>
                        <select name="FAF" value={form.FAF} onChange={handleChange} className='w-full rounded border p-2'>
                            <option value="0">acune activité</option>
                            <option value="1">1 à 2 jours activité par semaine</option>
                            <option value="2">2 à 4 jours activité par semaine</option>
                            <option value="3"> plus de 4 jours d&apos;activité par semaine</option>
                        </select>
                    </div>

                    <div>
                        <label className="mb-1 block text-sm font-medium">temps passer devant les écrans</label>
                        <select name="TUE" value={form.TUE} onChange={handleChange} className='w-full rounded border p-2'>
                            <option value="0">entre 0 et 2 heures par jour</option>
                            <option value="1">entre 3 et 5 heures par jour</option>
                            <option value="2">plus de 5 heures par jour</option>
                        </select>
                    </div>

                    <div>
                        <label className="mb-1 block text-sm font-medium">moyenne de transport utiliser</label>
                        <select name="MTRANS" value={form.MTRANS} onChange={handleChange} className='w-full rounded border p-2'>
                            <option value="Automobile">voiture</option>
                            <option value="Motorbike">moto</option>
                            <option value="Bike">vélo</option>
                            <option value="Public_Transportation">transports en commun</option>
                            <option value="Walking">marche à pied</option>
                        </select>
                    </div>
                    <button type="submit" disabled={loading} className="rounded bg-black px-4 py-2 text-white disabled:opacity-50">{loading ? "Analyse ...":"Valider"}</button>
                </form>
                {error && <p className="mt-4 rounded bg-red-50 p-3 text-red-600">{error}</p>}
                {result && (
                    <div className='mt-6 space-y-3 rounded border border-slate-200 p-4'>
                        <h2 className='text-lg font-bold'>Résultat</h2>
                        <p>Prédiction : <strong>{result.predictionFr}</strong></p>
                        <p>Confiance : {(result.confidence*100).toFixed(1)} %</p>
                        <div className='space-y-1'>
                            {result.probabilities.map((p)=>(
                                <div key={p.label} className='flex justify-between text-sm'>
                                    <span>{p.labelFr}</span>
                                    <span>{(p.probability*100).toFixed(1)} %</span>
                                </div>
                            ))}
                        </div>
                        <p className='text-xs text-slate-500'>
                            Modèle : {result.model.name}
                        </p>
                    </div>
                )}

            </div>
        </div>
    )
}