import { NextResponse } from 'next/server'
import { getAllProjects, createProject } from '@/lib/projects'

export async function GET() {
  try {
    const projects = getAllProjects()
    return NextResponse.json(projects)
  } catch {
    return NextResponse.json({ error: 'Failed to load projects' }, { status: 500 })
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json()
    const { name } = body

    if (typeof name !== 'string' || name.trim().length === 0) {
      return NextResponse.json({ error: 'Project name is required' }, { status: 400 })
    }
    if (name.length > 60) {
      return NextResponse.json({ error: 'Project name must be 60 characters or fewer' }, { status: 400 })
    }

    const project = createProject(name.trim())
    return NextResponse.json(project, { status: 201 })
  } catch (err) {
    return NextResponse.json({ error: 'Failed to create project' }, { status: 500 })
  }
}
