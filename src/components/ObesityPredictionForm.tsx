"use client";

import React, { useState } from "react";
import Button from "@/components/ui/Button";
import Alert from "@/components/ui/Alert";
import { Field, SelectField } from "@/components/ui/Field";

type Prediction={
    prediction:string;
    predictionFr:string;
    confidence:number;
    probabilities:{label:string;labelFr:string;probability:number}[];
    model:{name:string;version:string};
};

type Option=[value:string,label:string];
const YES_NO:Option[]=[["yes","Oui"],["no","Non"]];
const FREQUENCY:Option[]=[["no","Non"],["Sometimes","Parfois"],["Frequently","Fréquemment"],["Always","Toujours"]];

//les listes de choix : les valeurs envoyées au modèle ne changent pas, seuls les libellés sont affichés
const FIELDS={
    family_history_with_overweight:{label:"Antécédents familiaux de surpoids",options:YES_NO},
    FAVC:{label:"Consommation fréquente d'aliments riches en calories",options:YES_NO},
    FCVC:{label:"Fréquence de consommation de légumes",options:[["1","Jamais"],["2","Parfois"],["3","Toujours"]] as Option[]},
    NCP:{label:"Nombre de repas principaux par jour",options:[["1","Un seul repas"],["2","Deux repas"],["3","Trois repas"],["4","Quatre repas"]] as Option[]},
    CAEC:{label:"Consommation d'aliments entre les repas",options:FREQUENCY},
    CH2O:{label:"Consommation quotidienne d'eau",options:[["1","Moins de 1 litre"],["2","Entre 1 et 2 litres"],["3","Plus de 2 litres"]] as Option[]},
    CALC:{label:"Consommation d'alcool",options:FREQUENCY},
    SMOKE:{label:"Fumez-vous ?",options:YES_NO},
    SCC:{label:"Surveillez-vous vos apports en calories ?",options:YES_NO},
    FAF:{label:"Activité physique",options:[["0","Aucune activité"],["1","1 à 2 jours par semaine"],["2","2 à 4 jours par semaine"],["3","Plus de 4 jours par semaine"]] as Option[]},
    TUE:{label:"Temps passé devant les écrans",options:[["0","Entre 0 et 2 heures par jour"],["1","Entre 3 et 5 heures par jour"],["2","Plus de 5 heures par jour"]] as Option[]},
    MTRANS:{label:"Moyen de transport habituel",options:[["Automobile","Voiture"],["Motorbike","Moto"],["Bike","Vélo"],["Public_Transportation","Transports en commun"],["Walking","Marche à pied"]] as Option[]},
};
type FieldName=keyof typeof FIELDS;

const SECTIONS:{title:string;fields:FieldName[]}[]=[
    {title:"Antécédents",fields:["family_history_with_overweight"]},
    {title:"Alimentation",fields:["FAVC","FCVC","NCP","CAEC","CH2O","CALC","SCC"]},
    {title:"Mode de vie",fields:["SMOKE","FAF","TUE","MTRANS"]},
];

export default function ObesityFormSimple(){
    const [form,setForm]=useState({
        Age:"",
        Height:"",
        Weight:"",
        FCVC:"2",
        NCP:"3",
        CH2O:"2",
        FAF:"1",
        TUE:"1",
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
            Height: Number(form.Height),
            Weight:Number(form.Weight),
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

    const sectionClass="rounded-card border border-border bg-surface p-6 shadow-card";

    return (
        <div className="flex flex-col gap-6">
            <div>
                <h1 className="text-3xl font-bold tracking-tight">Catégorie de poids</h1>
                <p className="mt-1.5 text-muted">Quelques informations pour estimer une catégorie de poids à partir des habitudes de vie.</p>
            </div>

            <form onSubmit={handleSubmit} className="flex flex-col gap-6">
                <section className={sectionClass} aria-labelledby="sec-profile">
                    <h2 id="sec-profile" className="text-lg font-semibold">Profil</h2>
                    <div className="mt-4 grid gap-4 sm:grid-cols-2">
                        <SelectField id="Gender" name="Gender" label="Sexe" value={form.Gender} onChange={handleChange} required>
                            <option value="Female">Femme</option>
                            <option value="Male">Homme</option>
                        </SelectField>
                        <Field id="Age" name="Age" label="Âge" type="number" min="14" max="100" placeholder="Ex : 30" value={form.Age} onChange={handleChange} required />
                        <Field id="Height" name="Height" label="Taille (en mètres)" type="number" min="1.4" max="2.1" step="0.01" placeholder="Ex : 1.75" value={form.Height} onChange={handleChange} required />
                        <Field id="Weight" name="Weight" label="Poids (en kg)" type="number" min="35" max="200" step="0.1" placeholder="Ex : 70" value={form.Weight} onChange={handleChange} required />
                    </div>
                </section>

                {SECTIONS.map((section)=>(
                    <section key={section.title} className={sectionClass} aria-label={section.title}>
                        <h2 className="text-lg font-semibold">{section.title}</h2>
                        <div className="mt-4 grid gap-4 sm:grid-cols-2">
                            {section.fields.map((name)=>(
                                <SelectField key={name} id={name} name={name} label={FIELDS[name].label} value={form[name]} onChange={handleChange}>
                                    {FIELDS[name].options.map(([value,label])=>(
                                        <option key={value} value={value}>{label}</option>
                                    ))}
                                </SelectField>
                            ))}
                        </div>
                    </section>
                ))}

                {error && <Alert variant="error">{error}</Alert>}

                <div className="flex flex-wrap items-center gap-4">
                    <Button type="submit" disabled={loading}>{loading ? "Analyse en cours..." : "Estimer la catégorie"}</Button>
                    <p className="text-xs text-muted">Les informations saisies sont envoyées au service de prédiction et ne sont pas enregistrées par l&apos;application.</p>
                </div>
            </form>

            {result && (
                <section className={sectionClass} aria-labelledby="sec-result" aria-live="polite">
                    <h2 id="sec-result" className="text-lg font-semibold">Résultat</h2>
                    <p className="mt-3 text-2xl font-bold tracking-tight">{result.predictionFr}</p>
                    <p className="mt-1 text-sm text-muted">Confiance du modèle : <strong className="font-semibold text-foreground">{(result.confidence*100).toFixed(1)} %</strong></p>

                    <ul className="mt-5 flex flex-col gap-3">
                        {result.probabilities.map((p)=>(
                            <li key={p.label}>
                                <div className="mb-1 flex justify-between text-sm">
                                    <span>{p.labelFr}</span>
                                    <span className="font-semibold tabular-nums">{(p.probability*100).toFixed(1)} %</span>
                                </div>
                                <div className="h-2 overflow-hidden rounded-full bg-surface-muted" role="presentation">
                                    <div className="h-full rounded-full bg-brand-gradient" style={{width:`${Math.max(0,Math.min(100,p.probability*100))}%`}} />
                                </div>
                            </li>
                        ))}
                    </ul>

                    <p className="mt-5 text-xs text-muted">
                        Estimation indicative fournie par le modèle {result.model.name} : elle ne constitue pas un diagnostic médical.
                    </p>
                </section>
            )}
        </div>
    )
}
