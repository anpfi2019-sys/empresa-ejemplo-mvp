import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { parsePayrollPDF } from '@/lib/pdf-parser'
import { writeFile, mkdir } from 'fs/promises'
import { existsSync } from 'fs'
import path from 'path'

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const month = searchParams.get('month') ? parseInt(searchParams.get('month')!) : undefined
  const year = searchParams.get('year') ? parseInt(searchParams.get('year')!) : undefined
  const where: any = {}
  if (month) where.month = month
  if (year) where.year = year

  const payrolls = await prisma.payroll.findMany({
    where,
    include: { worker: true, file: true },
    orderBy: [{ year: 'desc' }, { month: 'desc' }, { worker: { name: 'asc' } }],
  })
  return NextResponse.json(payrolls)
}

export async function POST(req: NextRequest) {
  const contentType = req.headers.get('content-type') ?? ''
  if (contentType.includes('multipart/form-data')) {
    return handleUpload(req)
  }
  const body = await req.json()
  const payroll = await prisma.payroll.create({
    data: {
      workerId: body.workerId,
      detectedWorkerName: body.workerName,
      month: body.month,
      year: body.year,
      salaryAmount: body.salaryAmount,
      socialSecurityAmount: body.socialSecurityAmount,
      totalCompanyCost: body.totalCompanyCost,
      status: body.status ?? 'pending',
      notes: body.notes,
    },
    include: { worker: true },
  })
  return NextResponse.json(payroll, { status: 201 })
}

export async function PATCH(req: NextRequest) {
  const body = await req.json()
  const payroll = await prisma.payroll.update({
    where: { id: body.id },
    data: {
      workerId: body.workerId,
      month: body.month,
      year: body.year,
      salaryAmount: body.salaryAmount,
      socialSecurityAmount: body.socialSecurityAmount,
      totalCompanyCost: body.totalCompanyCost,
      status: body.status,
      notes: body.notes,
    },
    include: { worker: true },
  })
  return NextResponse.json(payroll)
}

async function handleUpload(req: NextRequest) {
  const formData = await req.formData()
  const files = formData.getAll('files') as File[]
  const results = []

  const uploadsDir = path.join(process.cwd(), 'uploads', 'nominas')
  if (!existsSync(uploadsDir)) await mkdir(uploadsDir, { recursive: true })
  const workers = await prisma.worker.findMany()

  for (const file of files) {
    try {
      const buffer = Buffer.from(await file.arrayBuffer())
      const fileName = `${Date.now()}_${file.name}`
      const filePath = path.join(uploadsDir, fileName)
      await writeFile(filePath, buffer)

      const uploadedFile = await prisma.uploadedFile.create({
        data: {
          originalName: file.name,
          storedPath: filePath,
          fileType: 'pdf',
          source: 'manual_upload',
          status: 'processed',
          relatedEntityType: 'payroll',
        },
      })

      const parsed = await parsePayrollPDF(buffer)
      const worker = parsed.workerName
        ? workers.find(w => w.name.toLowerCase() === parsed.workerName!.toLowerCase())
        : undefined

      const payroll = await prisma.payroll.create({
        data: {
          fileId: uploadedFile.id,
          workerId: worker?.id,
          detectedWorkerName: parsed.workerName,
          month: parsed.month ?? new Date().getMonth() + 1,
          year: parsed.year ?? new Date().getFullYear(),
          salaryAmount: parsed.salary,
          socialSecurityAmount: parsed.socialSecurity,
          totalCompanyCost: parsed.totalCompanyCost,
          status: parsed.confidence > 0.5 ? 'pending' : 'error',
          confidence: parsed.confidence,
          notes: !parsed.totalCompanyCost ? 'Coste empresa no detectado — revisar manualmente' : undefined,
        },
      })

      await prisma.reviewItem.create({
        data: {
          type: 'payroll_pending',
          title: `Nómina de ${parsed.workerName ?? file.name}`,
          description: `Mes ${parsed.month ?? '?'}/${parsed.year ?? '?'}. ${!parsed.totalCompanyCost ? 'Falta coste empresa.' : ''}`,
          status: 'pending',
          relatedEntityType: 'payroll',
          relatedEntityId: payroll.id,
        },
      })

      results.push({ name: file.name, status: 'ok', payroll, confidence: parsed.confidence })
    } catch (err) {
      results.push({ name: file.name, status: 'error', message: String(err) })
    }
  }
  return NextResponse.json({ results })
}
