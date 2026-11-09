import { NextResponse } from "next/server";

import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { clinicSchema, updateClinicSchema } from "@/lib/validations";

async function getAuthenticatedUserId() {
    const session = await getSession();
    return session?.userId ?? null;
}

function validationError(message: string) {
    return NextResponse.json({ error: message }, { status: 400 });
}

export async function GET() {
    const userId = await getAuthenticatedUserId();
    if (!userId) {
        return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    }

    const clinic = await prisma.clinic.findUnique({
        where: { ownerId: userId },
        select: {
            id: true,
            name: true,
            address: true,
            phone: true,
            specialty: true,
            createdAt: true,
            updatedAt: true,
        },
    });

    if (!clinic) {
        return NextResponse.json({ error: "Clinic profile not found" }, { status: 404 });
    }

    return NextResponse.json({ clinic });
}

export async function POST(request: Request) {
    const userId = await getAuthenticatedUserId();
    if (!userId) {
        return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    }

    const body = await request.json().catch(() => null);
    const result = clinicSchema.safeParse(body);
    if (!result.success) {
        return validationError(result.error.issues[0].message);
    }

    const existingClinic = await prisma.clinic.findUnique({
        where: { ownerId: userId },
        select: { id: true },
    });
    if (existingClinic) {
        return NextResponse.json(
            { error: "A clinic profile already exists for this account" },
            { status: 409 },
        );
    }

    const clinic = await prisma.clinic.create({
        data: {
            ownerId: userId,
            ...result.data,
        },
        select: {
            id: true,
            name: true,
            address: true,
            phone: true,
            specialty: true,
            createdAt: true,
            updatedAt: true,
        },
    });

    return NextResponse.json({ clinic }, { status: 201 });
}

export async function PATCH(request: Request) {
    const userId = await getAuthenticatedUserId();
    if (!userId) {
        return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    }

    const body = await request.json().catch(() => null);
    const result = updateClinicSchema.safeParse(body);
    if (!result.success) {
        return validationError(result.error.issues[0].message);
    }

    const existingClinic = await prisma.clinic.findUnique({
        where: { ownerId: userId },
        select: { id: true },
    });
    if (!existingClinic) {
        return NextResponse.json({ error: "Clinic profile not found" }, { status: 404 });
    }

    const clinic = await prisma.clinic.update({
        where: { ownerId: userId },
        data: result.data,
        select: {
            id: true,
            name: true,
            address: true,
            phone: true,
            specialty: true,
            createdAt: true,
            updatedAt: true,
        },
    });

    return NextResponse.json({ clinic });
}
