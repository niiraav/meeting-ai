import fs from 'fs'
import path from 'path'
import { Project, Meeting } from '@/types'

const DATA_DIR = path.join(process.cwd(), 'data', 'projects')

function ensureDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true })
  }
}

function getAllProjects(): Project[] {
  ensureDir()
  try {
    const files = fs.readdirSync(DATA_DIR).filter((f) => f.endsWith('.json'))
    const projects = files.map((f) => {
      const raw = fs.readFileSync(path.join(DATA_DIR, f), 'utf-8')
      return JSON.parse(raw) as Project
    })
    return projects.sort((a, b) => {
      const aLast = a.meetings.length
        ? a.meetings[a.meetings.length - 1].date
        : a.createdAt
      const bLast = b.meetings.length
        ? b.meetings[b.meetings.length - 1].date
        : b.createdAt
      return new Date(bLast).getTime() - new Date(aLast).getTime()
    })
  } catch {
    return []
  }
}

function getProject(id: string): Project | null {
  ensureDir()
  const filePath = path.join(DATA_DIR, `${id}.json`)
  try {
    if (!fs.existsSync(filePath)) return null
    const raw = fs.readFileSync(filePath, 'utf-8')
    return JSON.parse(raw) as Project
  } catch {
    return null
  }
}

function saveProject(project: Project): void {
  ensureDir()
  const filePath = path.join(DATA_DIR, `${project.id}.json`)
  fs.writeFileSync(filePath, JSON.stringify(project, null, 2), 'utf-8')
}

function createProject(name: string): Project {
  const project: Project = {
    id: `proj_${Date.now()}`,
    name,
    createdAt: new Date().toISOString(),
    meetings: [],
  }
  saveProject(project)
  return project
}

function addMeetingToProject(projectId: string, meeting: Meeting): void {
  const project = getProject(projectId)
  if (!project) {
    throw new Error(`Project not found: ${projectId}`)
  }
  
  // Check if meeting with this ID already exists to prevent duplicates
  const existingMeeting = project.meetings.find(m => m.id === meeting.id)
  if (existingMeeting) {
    console.warn(`Meeting ${meeting.id} already exists in project ${projectId}, skipping duplicate`)
    return
  }
  
  // Also check for meetings with very similar timestamps (within 1 second) to prevent near-duplicates
  const meetingTime = new Date(meeting.date).getTime()
  const similarMeeting = project.meetings.find(m => 
    Math.abs(new Date(m.date).getTime() - meetingTime) < 1000
  )
  if (similarMeeting) {
    console.warn(`Meeting with similar timestamp already exists in project ${projectId}, skipping potential duplicate`)
    return
  }
  
  project.meetings.push(meeting)
  saveProject(project)
}

export { getAllProjects, getProject, saveProject, createProject, addMeetingToProject }
