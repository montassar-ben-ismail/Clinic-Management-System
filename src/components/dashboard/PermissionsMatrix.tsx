import {
    MODULES,
    MODULE_LABELS,
    PERMISSIONS,
    ROLES,
    ROLE_LABELS,
    type Action,
} from "@/lib/permissions";

const ACTION_LABEL: Record<Action, string> = { read: "Lire", write: "Écrire", delete: "Supprimer", export: "Exporter" };

//tableau en lecture seule : ce que chaque rôle peut faire dans chaque module
export default function PermissionsMatrix() {
    return (
        <div className="overflow-x-auto">
            <table className="w-full min-w-[32rem] text-left text-sm">
                <thead>
                    <tr className="border-b border-border text-muted">
                        <th className="py-2 pr-4 font-medium">Module</th>
                        {ROLES.map((role) => (
                            <th key={role} className="px-2 py-2 font-medium">{ROLE_LABELS[role]}</th>
                        ))}
                    </tr>
                </thead>
                <tbody>
                    {MODULES.map((module) => (
                        <tr key={module} className="border-b border-border last:border-0">
                            <td className="py-2.5 pr-4 font-medium">{MODULE_LABELS[module]}</td>
                            {ROLES.map((role) => {
                                const actions = PERMISSIONS[role][module];
                                return (
                                    <td key={role} className="px-2 py-2.5 text-xs">
                                        {actions.length === 0
                                            ? <span className="text-muted">Aucun accès</span>
                                            : actions.map((a) => ACTION_LABEL[a]).join(", ")}
                                    </td>
                                );
                            })}
                        </tr>
                    ))}
                </tbody>
            </table>
            <p className="mt-3 text-xs text-muted">
                Consultations : un praticien lit celles de ses confrères ; un administrateur ne lit que les siennes
                (s&apos;il est lui-même praticien) ; seul l&apos;auteur modifie son brouillon et signe.
            </p>
        </div>
    );
}
