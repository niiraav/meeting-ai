import { NextResponse } from 'next/server'
import { getProject } from '@/lib/projects'

export async function GET(
  _request: Request,
  { params }: { params: { id: string } }
) {
  try {
    const project = getProject(params.id)
    if (!project) {
      return NextResponse.json({ error: 'Project not found' }, { status: 404 })
    }
    return NextResponse.json(project)
  } catch {
    return NextResponse.json({ error: 'Failed to load project' }, { status: 500 })
  }
}
