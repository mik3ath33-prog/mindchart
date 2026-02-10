"use client"

import React, { useState, useRef, useEffect } from 'react'
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Textarea } from "@/components/ui/textarea"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Maximize2, ZoomIn, ZoomOut, Send, X, Settings, Loader2, Plus, Sparkles, ChevronLeft, ChevronRight, Home, AlertCircle } from "lucide-react"

interface Node {
  id: string
  type: 'sun' | 'planet' | 'moon'
  content: string
  position: { x: number; y: number }
  parentId: string | null
  isActive: boolean
  predictions?: string[]
  isLocked?: boolean
  depth: number
  radius: number
  orbitRadius?: number
  orbitAngle?: number
  isUsed?: boolean
  createdAt?: number
}

interface Edge {
  id: string
  source: string
  target: string
  isActive: boolean
}

interface APIConfig {
  provider: 'groq' | 'gemini'
  apiKey: string
  model: string
}

export default function SolarSystemInterface() {
  const [nodes, setNodes] = useState<Node[]>([
    {
      id: 'sun',
      type: 'sun',
      content: 'Start',
      position: { x: 0, y: 0 },
      parentId: null,
      isActive: true,
      predictions: [],
      isLocked: false,
      depth: 0,
      radius: 80,
      createdAt: 0
    }
  ])
  
  const [edges, setEdges] = useState<Edge[]>([])
  const [zoom, setZoom] = useState(0.7)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const [isDragging, setIsDragging] = useState(false)
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 })
  const canvasRef = useRef<HTMLDivElement>(null)
  const [showPromptDialog, setShowPromptDialog] = useState(false)
  const [promptText, setPromptText] = useState('')
  const [currentPromptNode, setCurrentPromptNode] = useState<string | null>(null)
  const [canvasSize, setCanvasSize] = useState({ width: 800, height: 600 })
  const [showSettings, setShowSettings] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const [hoveredNode, setHoveredNode] = useState<string | null>(null)
  const [tooltipPosition, setTooltipPosition] = useState<{ x: number; y: number } | null>(null)
  const [currentViewNodeId, setCurrentViewNodeId] = useState<string>('sun')
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  
  const [apiConfig, setApiConfig] = useState<APIConfig>({
    provider: 'groq',
    apiKey: '',
    model: 'llama-3.1-8b-instant'
  })

  useEffect(() => {
    const updateSize = () => {
      setCanvasSize({
        width: window.innerWidth,
        height: window.innerHeight
      })
    }
    
    updateSize()
    window.addEventListener('resize', updateSize)
    return () => window.removeEventListener('resize', updateSize)
  }, [])

  useEffect(() => {
    const saved = localStorage.getItem('apiConfig')
    if (saved) {
      try {
        setApiConfig(JSON.parse(saved))
      } catch (e) {
        console.error('Failed to load saved config:', e)
      }
    }
  }, [])

  const saveAPIConfig = () => {
    localStorage.setItem('apiConfig', JSON.stringify(apiConfig))
    setShowSettings(false)
    setErrorMessage(null)
  }

  const centerOnNode = (nodeId: string) => {
    const node = nodes.find(n => n.id === nodeId)
    if (!node) {
      console.error(`Cannot find node: ${nodeId}`)
      return
    }

    const targetPanX = -node.position.x * zoom
    const targetPanY = -node.position.y * zoom

    const startPan = { ...pan }
    const duration = 500
    let startTime: number | null = null

    const animate = (timestamp: number) => {
      if (!startTime) startTime = timestamp
      const elapsed = timestamp - startTime
      const progress = Math.min(elapsed / duration, 1)

      const easeProgress = progress < 0.5
        ? 2 * progress * progress
        : 1 - Math.pow(-2 * progress + 2, 2) / 2

      const newX = startPan.x + (targetPanX - startPan.x) * easeProgress
      const newY = startPan.y + (targetPanY - startPan.y) * easeProgress

      setPan({ x: newX, y: newY })

      if (progress < 1) {
        requestAnimationFrame(animate)
      }
    }

    requestAnimationFrame(animate)
    setCurrentViewNodeId(nodeId)
  }

  const getPlanetHistory = (): Node[] => {
    return nodes
      .filter(n => n.type === 'planet')
      .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0))
  }

  const navigateToSun = () => {
    centerOnNode('sun')
  }

  const navigateToPrevious = () => {
    const planets = getPlanetHistory()
    
    if (currentViewNodeId === 'sun') {
      return
    }
    
    const currentIndex = planets.findIndex(p => p.id === currentViewNodeId)
    
    if (currentIndex === 0) {
      centerOnNode('sun')
    } else if (currentIndex > 0) {
      centerOnNode(planets[currentIndex - 1].id)
    }
  }

  const navigateToNext = () => {
    const planets = getPlanetHistory()
    
    if (currentViewNodeId === 'sun') {
      if (planets.length > 0) {
        centerOnNode(planets[0].id)
      }
      return
    }
    
    const currentIndex = planets.findIndex(p => p.id === currentViewNodeId)
    
    if (currentIndex >= 0 && currentIndex < planets.length - 1) {
      centerOnNode(planets[currentIndex + 1].id)
    }
  }

  const handleMouseDown = (e: React.MouseEvent) => {
    if (e.target === canvasRef.current || (e.target as HTMLElement).tagName === 'svg' || (e.target as HTMLElement).tagName === 'path' || (e.target as HTMLElement).tagName === 'circle') {
      setIsDragging(true)
      setDragStart({ x: e.clientX - pan.x, y: e.clientY - pan.y })
    }
  }

  const handleMouseMove = (e: React.MouseEvent) => {
    if (isDragging) {
      setPan({
        x: e.clientX - dragStart.x,
        y: e.clientY - dragStart.y
      })
    }
  }

  const handleMouseUp = () => {
    setIsDragging(false)
  }

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault()
    
    const rect = canvasRef.current?.getBoundingClientRect()
    if (!rect) return
    
    const mouseX = e.clientX - rect.left
    const mouseY = e.clientY - rect.top
    
    const worldX = (mouseX - canvasSize.width / 2 - pan.x) / zoom
    const worldY = (mouseY - canvasSize.height / 2 - pan.y) / zoom
    
    const delta = e.deltaY > 0 ? 0.9 : 1.1
    const newZoom = Math.max(0.1, Math.min(3, zoom * delta))
    
    const newPanX = mouseX - canvasSize.width / 2 - worldX * newZoom
    const newPanY = mouseY - canvasSize.height / 2 - worldY * newZoom
    
    setZoom(newZoom)
    setPan({ x: newPanX, y: newPanY })
  }

  const recenter = () => {
    centerOnNode(currentViewNodeId)
  }

  const drawOrbitPath = (x1: number, y1: number, x2: number, y2: number) => {
    const dx = x2 - x1
    const dy = y2 - y1
    const distance = Math.sqrt(dx * dx + dy * dy)
    
    const midX = (x1 + x2) / 2
    const midY = (y1 + y2) / 2
    
    const perpX = -dy / distance
    const perpY = dx / distance
    const curveAmount = distance * 0.15
    
    const controlX = midX + perpX * curveAmount
    const controlY = midY + perpY * curveAmount
    
    return `M ${x1},${y1} Q ${controlX},${controlY} ${x2},${y2}`
  }

  const getConversationPath = (nodeId: string): Array<{role: string, content: string}> => {
    const path: Array<{role: string, content: string}> = []
    let currentId: string | null = nodeId
    
    while (currentId) {
      const node = nodes.find(n => n.id === currentId)
      if (!node) break
      
      if ((node.type === 'sun' || node.type === 'moon') && node.isLocked) {
        path.unshift({ role: 'user', content: node.content })
      } else if (node.type === 'planet') {
        path.unshift({ role: 'assistant', content: node.content })
      }
      
      currentId = node.parentId
    }
    
    return path
  }

  const callGroqAPI = async (messages: Array<{role: string, content: string}>) => {
    console.log('Calling Groq API with messages:', messages)
    console.log('API Key present:', !!apiConfig.apiKey)
    console.log('Model:', apiConfig.model)

    const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiConfig.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: apiConfig.model,
        messages: [
          {
            role: 'system',
            content: `You are a helpful assistant in a branching conversation interface. Your role is to provide clear, informative responses and suggest intelligent follow-up questions.

CRITICAL: You MUST respond with valid JSON in this exact format:
{
  "response": "Your detailed answer here",
  "suggestions": [
    "First specific follow-up question",
    "Second specific follow-up question", 
    "Third specific follow-up question"
  ]
}

Guidelines for suggestions:
- Make them SPECIFIC to the conversation context
- Each should explore a different angle or deeper aspect
- Keep them concise (under 50 characters each)
- Make them actionable and interesting
- NO generic phrases like "tell me more" or "what else"
- Base them on natural conversation flow

Example good suggestions:
- "How does this apply in practice?"
- "What are the main challenges?"
- "Compare to alternative methods?"

DO NOT use generic suggestions. Every suggestion must be contextually relevant and specific to what was just discussed.`
          },
          ...messages
        ],
        temperature: 0.7,
        max_tokens: 2000,
        response_format: { type: "json_object" }
      })
    })

    console.log('Response status:', response.status)

    if (!response.ok) {
      const errorText = await response.text()
      console.error('API Error:', errorText)
      throw new Error(`API Error (${response.status}): ${errorText}`)
    }

    const data = await response.json()
    console.log('API Response:', data)
    
    const content = data.choices[0].message.content
    
    try {
      const parsed = JSON.parse(content)
      
      if (!parsed.suggestions || !Array.isArray(parsed.suggestions) || parsed.suggestions.length === 0) {
        return {
          response: parsed.response || content,
          suggestions: [
            'What are practical applications?',
            'What challenges might arise?',
            'How does this compare?'
          ]
        }
      }
      
      return {
        response: parsed.response,
        suggestions: parsed.suggestions.slice(0, 3)
      }
    } catch (error) {
      console.error('JSON parse error:', error)
      return {
        response: content,
        suggestions: [
          'Can you elaborate on this?',
          'What are key implications?',
          'How would this work?'
        ]
      }
    }
  }

  const calculateNodeRadius = (content: string, type: 'sun' | 'planet' | 'moon'): number => {
    if (type === 'sun') {
      return 80
    } else if (type === 'planet') {
      return 120
    } else {
      return 60
    }
  }

  const calculateMoonOrbit = (planetNode: Node, sunNode: Node, moonCount: number, moonIndex: number) => {
    const orbitRadius = 220
    
    const dx = sunNode.position.x - planetNode.position.x
    const dy = sunNode.position.y - planetNode.position.y
    const angleToSun = Math.atan2(dy, dx)
    
    const oppositeAngle = angleToSun + Math.PI
    
    const arcSpan = (2 * Math.PI) / 3
    const startAngle = oppositeAngle - arcSpan / 2
    
    const minSpacing = 0.4
    const totalSpacing = Math.max(arcSpan, minSpacing * (moonCount - 1))
    const angleStep = moonCount > 1 ? totalSpacing / (moonCount - 1) : 0
    
    const angle = startAngle + (angleStep * moonIndex)
    
    return {
      x: planetNode.position.x + Math.cos(angle) * orbitRadius,
      y: planetNode.position.y + Math.sin(angle) * orbitRadius,
      angle: angle
    }
  }

  const findAvailableOrbitSlot = (sunNode: Node, existingPlanets: Node[], existingNodes: Node[]): { x: number; y: number; orbitRadius: number; angle: number } => {
    const baseOrbitRadius = 400
    const orbitIncrement = 350
    const planetsPerRing = 12
    const minSystemDistance = 600
    
    const planetsByRing: { [key: number]: Node[] } = {}
    existingPlanets.forEach(planet => {
      if (planet.orbitRadius) {
        const ringIndex = Math.round((planet.orbitRadius - baseOrbitRadius) / orbitIncrement)
        if (!planetsByRing[ringIndex]) {
          planetsByRing[ringIndex] = []
        }
        planetsByRing[ringIndex].push(planet)
      }
    })
    
    let targetRing = 0
    while (planetsByRing[targetRing] && planetsByRing[targetRing].length >= planetsPerRing) {
      targetRing++
    }
    
    const orbitRadius = baseOrbitRadius + (targetRing * orbitIncrement)
    const planetsInRing = planetsByRing[targetRing] || []
    
    const angleStep = (Math.PI * 2) / planetsPerRing
    const candidatePositions: Array<{ angle: number; x: number; y: number; score: number }> = []
    
    for (let i = 0; i < planetsPerRing * 2; i++) {
      const testAngle = (angleStep / 2) * i
      const testX = sunNode.position.x + Math.cos(testAngle) * orbitRadius
      const testY = sunNode.position.y + Math.sin(testAngle) * orbitRadius
      
      let minDistToExisting = Infinity
      
      existingPlanets.forEach(planet => {
        const dx = planet.position.x - testX
        const dy = planet.position.y - testY
        const dist = Math.sqrt(dx * dx + dy * dy)
        minDistToExisting = Math.min(minDistToExisting, dist)
        
        const planetMoons = existingNodes.filter(n => n.parentId === planet.id)
        planetMoons.forEach(moon => {
          const moonDx = moon.position.x - testX
          const moonDy = moon.position.y - testY
          const moonDist = Math.sqrt(moonDx * moonDx + moonDy * moonDy)
          minDistToExisting = Math.min(minDistToExisting, moonDist)
        })
      })
      
      if (minDistToExisting >= minSystemDistance) {
        candidatePositions.push({
          angle: testAngle,
          x: testX,
          y: testY,
          score: minDistToExisting
        })
      }
    }
    
    if (candidatePositions.length === 0) {
      targetRing++
      const newOrbitRadius = baseOrbitRadius + (targetRing * orbitIncrement)
      const fallbackAngle = Math.random() * Math.PI * 2
      return {
        x: sunNode.position.x + Math.cos(fallbackAngle) * newOrbitRadius,
        y: sunNode.position.y + Math.sin(fallbackAngle) * newOrbitRadius,
        orbitRadius: newOrbitRadius,
        angle: fallbackAngle
      }
    }
    
    candidatePositions.sort((a, b) => b.score - a.score)
    const bestPosition = candidatePositions[0]
    
    return {
      x: bestPosition.x,
      y: bestPosition.y,
      orbitRadius: orbitRadius,
      angle: bestPosition.angle
    }
  }

  const getPlanetSystemBounds = (planetNode: Node, allNodes: Node[]): { minX: number; maxX: number; minY: number; maxY: number; centerX: number; centerY: number } => {
    const systemNodes = [planetNode, ...allNodes.filter(n => n.parentId === planetNode.id)]
    
    let minX = Infinity
    let maxX = -Infinity
    let minY = Infinity
    let maxY = -Infinity
    
    systemNodes.forEach(node => {
      minX = Math.min(minX, node.position.x - node.radius)
      maxX = Math.max(maxX, node.position.x + node.radius)
      minY = Math.min(minY, node.position.y - node.radius)
      maxY = Math.max(maxY, node.position.y + node.radius)
    })
    
    return { 
      minX, 
      maxX, 
      minY, 
      maxY,
      centerX: (minX + maxX) / 2,
      centerY: (minY + maxY) / 2
    }
  }

  const checkSystemOverlap = (system1Bounds: { minX: number; maxX: number; minY: number; maxY: number }, system2Bounds: { minX: number; maxX: number; minY: number; maxY: number }, buffer: number = 200): boolean => {
    return !(
      system1Bounds.maxX + buffer < system2Bounds.minX ||
      system1Bounds.minX - buffer > system2Bounds.maxX ||
      system1Bounds.maxY + buffer < system2Bounds.minY ||
      system1Bounds.minY - buffer > system2Bounds.maxY
    )
  }

  const adjustForOverlaps = (allNodes: Node[], newPlanetNode: Node, newMoonNodes: Node[]): Node[] => {
    let updatedNodes = [...allNodes]
    const maxIterations = 30
    const sunNode = updatedNodes.find(n => n.type === 'sun')!
    
    for (let iteration = 0; iteration < maxIterations; iteration++) {
      let hasOverlap = false
      
      const allPlanets = updatedNodes.filter(n => n.type === 'planet')
      const newPlanetIndex = updatedNodes.findIndex(n => n.id === newPlanetNode.id)
      const newPlanetBounds = getPlanetSystemBounds(updatedNodes[newPlanetIndex], updatedNodes)
      
      for (const existingPlanet of allPlanets) {
        if (existingPlanet.id === newPlanetNode.id) continue
        
        const existingBounds = getPlanetSystemBounds(existingPlanet, updatedNodes)
        
        if (checkSystemOverlap(newPlanetBounds, existingBounds, 200)) {
          hasOverlap = true
          
          const dx = newPlanetBounds.centerX - existingBounds.centerX
          const dy = newPlanetBounds.centerY - existingBounds.centerY
          const distance = Math.sqrt(dx * dx + dy * dy)
          
          if (distance < 10) {
            const randomAngle = Math.random() * Math.PI * 2
            const pushDistance = 300
            const pushX = Math.cos(randomAngle) * pushDistance
            const pushY = Math.sin(randomAngle) * pushDistance
            
            const newSystemIds = new Set([newPlanetNode.id, ...newMoonNodes.map(n => n.id)])
            updatedNodes = updatedNodes.map(node => {
              if (newSystemIds.has(node.id)) {
                return {
                  ...node,
                  position: {
                    x: node.position.x + pushX,
                    y: node.position.y + pushY
                  }
                }
              }
              return node
            })
          } else {
            const pushDistance = 250
            const pushX = (dx / distance) * pushDistance
            const pushY = (dy / distance) * pushDistance
            
            const newSystemIds = new Set([newPlanetNode.id, ...newMoonNodes.map(n => n.id)])
            updatedNodes = updatedNodes.map(node => {
              if (newSystemIds.has(node.id)) {
                return {
                  ...node,
                  position: {
                    x: node.position.x + pushX,
                    y: node.position.y + pushY
                  }
                }
              }
              return node
            })
          }
          
          const updatedNewPlanet = updatedNodes.find(n => n.id === newPlanetNode.id)!
          
          newMoonNodes.forEach((moon, index) => {
            const moonOrbit = calculateMoonOrbit(updatedNewPlanet, sunNode, newMoonNodes.length, index)
            const moonIndex = updatedNodes.findIndex(n => n.id === moon.id)
            if (moonIndex !== -1) {
              updatedNodes[moonIndex] = {
                ...updatedNodes[moonIndex],
                position: { x: moonOrbit.x, y: moonOrbit.y }
              }
            }
          })
          
          break
        }
      }
      
      if (!hasOverlap) break
    }
    
    return updatedNodes
  }

  const handleNodeClick = (nodeId: string) => {
    const node = nodes.find(n => n.id === nodeId)
    if (!node || node.isLocked || node.isUsed) return
    
    setHoveredNode(null)
    setCurrentPromptNode(nodeId)
    setShowPromptDialog(true)
    setPromptText('')
    setErrorMessage(null)
  }

  const handleNodeHover = (nodeId: string | null, screenX?: number, screenY?: number) => {
    if (nodeId && screenX !== undefined && screenY !== undefined) {
      const node = nodes.find(n => n.id === nodeId)
      if (node && ((node.type === 'moon' && node.content) || node.type === 'planet')) {
        setHoveredNode(nodeId)
        setTooltipPosition({ x: screenX, y: screenY })
      }
    } else {
      setHoveredNode(null)
      setTooltipPosition(null)
    }
  }

  const executePrompt = async (nodeId: string, prompt: string) => {
    console.log('executePrompt called with:', { nodeId, prompt })
    
    if (!prompt.trim()) {
      console.log('Empty prompt, returning')
      return
    }

    if (!apiConfig.apiKey) {
      console.log('No API key configured')
      setErrorMessage('Please configure your API key in settings first')
      setShowSettings(true)
      return
    }

    const parentNode = nodes.find(n => n.id === nodeId)
    if (!parentNode) {
      console.log('Parent node not found:', nodeId)
      return
    }

    console.log('Starting API call...')
    setIsLoading(true)
    setErrorMessage(null)

    try {
      let updatedNodes = nodes.map(n => 
        n.id === nodeId ? { ...n, isLocked: true, isUsed: true, content: prompt } : n
      )

      const conversationPath = getConversationPath(nodeId)
      conversationPath.push({ role: 'user', content: prompt })

      console.log('Calling API...')
      const result = await callGroqAPI(conversationPath)
      console.log('API call successful:', result)

      const planetId = `planet-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`
      const planetRadius = calculateNodeRadius(result.response, 'planet')
      
      const sunNode = updatedNodes.find(n => n.type === 'sun')!
      const existingPlanets = updatedNodes.filter(n => n.type === 'planet')
      
      const planetPosition = findAvailableOrbitSlot(sunNode, existingPlanets, updatedNodes)

      const newPlanetNode: Node = {
        id: planetId,
        type: 'planet',
        content: result.response,
        position: { x: planetPosition.x, y: planetPosition.y },
        parentId: 'sun',
        isActive: true,
        predictions: result.suggestions,
        isLocked: true,
        depth: parentNode.depth + 1,
        radius: planetRadius,
        orbitRadius: planetPosition.orbitRadius,
        orbitAngle: planetPosition.angle,
        createdAt: Date.now()
      }

      const moonCount = result.suggestions.length + 1
      const moonNodes: Node[] = []
      
      result.suggestions.forEach((suggestion, index) => {
        const moonRadius = calculateNodeRadius(suggestion, 'moon')
        const moonOrbit = calculateMoonOrbit(newPlanetNode, sunNode, moonCount, index)
        
        moonNodes.push({
          id: `moon-${planetId}-${index}`,
          type: 'moon',
          content: suggestion,
          position: { x: moonOrbit.x, y: moonOrbit.y },
          parentId: planetId,
          isActive: false,
          predictions: [],
          isLocked: false,
          isUsed: false,
          depth: newPlanetNode.depth + 1,
          radius: moonRadius,
          orbitRadius: 220,
          orbitAngle: moonOrbit.angle
        })
      })
      
      const customMoonOrbit = calculateMoonOrbit(newPlanetNode, sunNode, moonCount, moonCount - 1)
      moonNodes.push({
        id: `moon-${planetId}-custom`,
        type: 'moon',
        content: '',
        position: { x: customMoonOrbit.x, y: customMoonOrbit.y },
        parentId: planetId,
        isActive: false,
        predictions: [],
        isLocked: false,
        isUsed: false,
        depth: newPlanetNode.depth + 1,
        radius: 60,
        orbitRadius: 220,
        orbitAngle: customMoonOrbit.angle
      })

      updatedNodes = [...updatedNodes, newPlanetNode, ...moonNodes]
      updatedNodes = adjustForOverlaps(updatedNodes, newPlanetNode, moonNodes)

      const newEdge: Edge = {
        id: `edge-${nodeId}-${planetId}`,
        source: nodeId,
        target: planetId,
        isActive: true
      }

      const moonEdges: Edge[] = moonNodes.map(moon => ({
        id: `edge-${planetId}-${moon.id}`,
        source: planetId,
        target: moon.id,
        isActive: false
      }))

      console.log('Updating state with new nodes and edges')
      setNodes(updatedNodes)
      setEdges(prev => [...prev, newEdge, ...moonEdges])
      
      setTimeout(() => {
        const finalNode = updatedNodes.find(n => n.id === planetId)
        if (finalNode) {
          const targetPanX = -finalNode.position.x * zoom
          const targetPanY = -finalNode.position.y * zoom
          
          const startPan = { ...pan }
          const duration = 500
          let startTime: number | null = null

          const animate = (timestamp: number) => {
            if (!startTime) startTime = timestamp
            const elapsed = timestamp - startTime
            const progress = Math.min(elapsed / duration, 1)

            const easeProgress = progress < 0.5
              ? 2 * progress * progress
              : 1 - Math.pow(-2 * progress + 2, 2) / 2

            const newX = startPan.x + (targetPanX - startPan.x) * easeProgress
            const newY = startPan.y + (targetPanY - startPan.y) * easeProgress

            setPan({ x: newX, y: newY })

            if (progress < 1) {
              requestAnimationFrame(animate)
            }
          }

          requestAnimationFrame(animate)
          setCurrentViewNodeId(planetId)
        }
      }, 50)
      
    } catch (error) {
      console.error('Error in executePrompt:', error)
      const errorMsg = error instanceof Error ? error.message : 'Unknown error occurred'
      setErrorMessage(`Failed to get response: ${errorMsg}`)
    } finally {
      setIsLoading(false)
    }
  }

  const handleSubmitPrompt = async () => {
    console.log('handleSubmitPrompt called')
    console.log('promptText:', promptText)
    console.log('currentPromptNode:', currentPromptNode)
    
    if (!promptText.trim() || !currentPromptNode) {
      console.log('Invalid prompt or node')
      return
    }
    
    setShowPromptDialog(false)
    await executePrompt(currentPromptNode, promptText)
    setPromptText('')
  }

  const handleMoonClick = async (moonNode: Node) => {
    console.log('Moon clicked:', moonNode)
    
    if (moonNode.type !== 'moon' || moonNode.isUsed) {
      console.log('Moon not clickable')
      return
    }

    setHoveredNode(null)
    setTooltipPosition(null)

    setEdges(prev => prev.map(e => 
      e.target === moonNode.id ? { ...e, isActive: true } : e
    ))

    if (moonNode.content) {
      console.log('Moon has content, executing prompt')
      await executePrompt(moonNode.id, moonNode.content)
    } else {
      console.log('Moon is custom, showing dialog')
      setCurrentPromptNode(moonNode.id)
      setShowPromptDialog(true)
      setPromptText('')
    }
  }

  const getOrbitRadii = (): number[] => {
    const radii = new Set<number>()
    nodes.forEach(node => {
      if (node.type === 'planet' && node.orbitRadius) {
        radii.add(node.orbitRadius)
      }
    })
    return Array.from(radii).sort((a, b) => a - b)
  }

  const hoveredNodeData = hoveredNode ? nodes.find(n => n.id === hoveredNode) : null
  const planets = getPlanetHistory()
  const currentIndex = currentViewNodeId === 'sun' ? -1 : planets.findIndex(p => p.id === currentViewNodeId)
  const hasPrevious = currentIndex > -1
  const hasNext = currentIndex < planets.length - 1

  return (
    <div className="w-full h-screen bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950 overflow-hidden relative">
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,_var(--tw-gradient-stops))] from-blue-900/10 via-transparent to-transparent pointer-events-none" />
      
      {errorMessage && (
        <div className="absolute top-20 left-1/2 transform -translate-x-1/2 z-50 max-w-md">
          <div className="bg-red-900/95 backdrop-blur-xl rounded-xl p-4 shadow-2xl border border-red-700/50 flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-red-300 flex-shrink-0 mt-0.5" />
            <div className="flex-1">
              <div className="text-white font-medium mb-1">Error</div>
              <div className="text-red-200 text-sm">{errorMessage}</div>
            </div>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setErrorMessage(null)}
              className="text-red-300 hover:text-white hover:bg-red-800/50 flex-shrink-0"
            >
              <X className="w-4 h-4" />
            </Button>
          </div>
        </div>
      )}
      
      {isLoading && (
        <div className="absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 z-50">
          <div className="bg-slate-800/95 backdrop-blur-xl rounded-2xl p-6 shadow-2xl border border-slate-700/50">
            <div className="flex items-center gap-3">
              <Loader2 className="w-6 h-6 animate-spin text-blue-400" />
              <span className="text-white font-medium">Generating response...</span>
            </div>
          </div>
        </div>
      )}

      {hoveredNodeData && tooltipPosition && (
        <div
          className="absolute z-50 pointer-events-none"
          style={{
            left: `${tooltipPosition.x + 20}px`,
            top: `${tooltipPosition.y - 20}px`,
            maxWidth: hoveredNodeData.type === 'planet' ? '500px' : '320px'
          }}
        >
          <div className="bg-slate-800/98 backdrop-blur-xl rounded-xl p-4 shadow-2xl border border-slate-700/50">
            <div className="text-white text-sm leading-relaxed whitespace-pre-wrap">
              {hoveredNodeData.content}
            </div>
          </div>
        </div>
      )}
      
      <div className="absolute top-6 right-8 z-10 flex gap-3">
        <Button
          onClick={() => setShowSettings(true)}
          variant="secondary"
          size="icon"
          className="bg-slate-800/80 backdrop-blur-xl hover:bg-slate-700/80 border border-slate-700/50 shadow-xl"
        >
          <Settings className="w-4 h-4 text-slate-300" />
        </Button>
        <Button
          onClick={() => setZoom(prev => Math.min(3, prev * 1.2))}
          variant="secondary"
          size="icon"
          className="bg-slate-800/80 backdrop-blur-xl hover:bg-slate-700/80 border border-slate-700/50 shadow-xl"
        >
          <ZoomIn className="w-4 h-4 text-slate-300" />
        </Button>
        <Button
          onClick={() => setZoom(prev => Math.max(0.1, prev * 0.8))}
          variant="secondary"
          size="icon"
          className="bg-slate-800/80 backdrop-blur-xl hover:bg-slate-700/80 border border-slate-700/50 shadow-xl"
        >
          <ZoomOut className="w-4 h-4 text-slate-300" />
        </Button>
        <Button
          onClick={recenter}
          variant="secondary"
          size="icon"
          className="bg-slate-800/80 backdrop-blur-xl hover:bg-slate-700/80 border border-slate-700/50 shadow-xl"
          title="Re-center current view"
        >
          <Maximize2 className="w-4 h-4 text-slate-300" />
        </Button>
      </div>

      <div className="absolute top-6 left-1/2 transform -translate-x-1/2 z-10 flex items-center gap-3 bg-slate-800/90 backdrop-blur-xl rounded-full px-4 py-2 border border-slate-700/50 shadow-xl">
        <Button
          onClick={navigateToSun}
          variant="ghost"
          size="icon"
          className="text-amber-400 hover:text-amber-300 hover:bg-slate-700/50 rounded-full"
          title="Go to Start"
        >
          <Home className="w-4 h-4" />
        </Button>
        
        <div className="w-px h-6 bg-slate-700/50" />
        
        <Button
          onClick={navigateToPrevious}
          variant="ghost"
          size="icon"
          disabled={!hasPrevious}
          className="text-slate-300 hover:text-white hover:bg-slate-700/50 disabled:opacity-30 disabled:cursor-not-allowed rounded-full"
          title="Previous Planet"
        >
          <ChevronLeft className="w-4 h-4" />
        </Button>
        
        <div className="text-white text-sm font-medium min-w-24 text-center">
          {currentIndex === -1 ? 'Start' : `${currentIndex + 1} / ${planets.length}`}
        </div>
        
        <Button
          onClick={navigateToNext}
          variant="ghost"
          size="icon"
          disabled={!hasNext}
          className="text-slate-300 hover:text-white hover:bg-slate-700/50 disabled:opacity-30 disabled:cursor-not-allowed rounded-full"
          title="Next Planet"
        >
          <ChevronRight className="w-4 h-4" />
        </Button>
      </div>

      {showSettings && (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
          <Card className="w-full max-w-md mx-4 bg-slate-900/95 backdrop-blur-xl border-slate-700/50 shadow-2xl">
            <CardHeader className="border-b border-slate-800/50">
              <CardTitle className="text-white flex items-center justify-between">
                <span className="flex items-center gap-2">
                  <Sparkles className="w-5 h-5 text-blue-400" />
                  API Configuration
                </span>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => setShowSettings(false)}
                  className="text-slate-400 hover:text-white hover:bg-slate-800"
                >
                  <X className="w-5 h-5" />
                </Button>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-5 pt-6">
              <div className="bg-blue-900/30 border border-blue-700/50 rounded-lg p-4 mb-4">
                <div className="flex items-start gap-3">
                  <AlertCircle className="w-5 h-5 text-blue-400 flex-shrink-0 mt-0.5" />
                  <div className="text-sm text-blue-200">
                    <div className="font-medium mb-1">Get your free API key:</div>
                    <div>Visit <a href="https://console.groq.com" target="_blank" rel="noopener noreferrer" className="underline hover:text-blue-100">console.groq.com</a></div>
                    <div className="text-xs mt-1 text-blue-300">Sign up and generate an API key in seconds!</div>
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="provider" className="text-slate-300 font-medium">Provider</Label>
                <Select
                  value={apiConfig.provider}
                  onValueChange={(value: 'groq' | 'gemini') => 
                    setApiConfig(prev => ({ ...prev, provider: value }))
                  }
                >
                  <SelectTrigger className="bg-slate-800/50 border-slate-700/50 text-white backdrop-blur-sm">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="bg-slate-800 border-slate-700">
                    <SelectItem value="groq" className="text-white">Groq</SelectItem>
                    <SelectItem value="gemini" className="text-white">Gemini</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {apiConfig.provider === 'groq' && (
                <div className="space-y-2">
                  <Label htmlFor="model" className="text-slate-300 font-medium">Model</Label>
                  <Select
                    value={apiConfig.model}
                    onValueChange={(value) => 
                      setApiConfig(prev => ({ ...prev, model: value }))
                    }
                  >
                    <SelectTrigger className="bg-slate-800/50 border-slate-700/50 text-white backdrop-blur-sm">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="bg-slate-800 border-slate-700">
                      <SelectItem value="llama-3.1-8b-instant" className="text-white">Llama 3.1 8B (Fast)</SelectItem>
                      <SelectItem value="llama-3.1-70b-versatile" className="text-white">Llama 3.1 70B</SelectItem>
                      <SelectItem value="mixtral-8x7b-32768" className="text-white">Mixtral 8x7B</SelectItem>
                      <SelectItem value="gemma2-9b-it" className="text-white">Gemma 2 9B</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              )}

              <div className="space-y-2">
                <Label htmlFor="apiKey" className="text-slate-300 font-medium">API Key</Label>
                <Input
                  id="apiKey"
                  type="password"
                  value={apiConfig.apiKey}
                  onChange={(e) => setApiConfig(prev => ({ ...prev, apiKey: e.target.value }))}
                  placeholder="Enter your API key"
                  className="bg-slate-800/50 border-slate-700/50 text-white placeholder-slate-500 backdrop-blur-sm"
                />
                <p className="text-xs text-slate-400">
                  {apiConfig.provider === 'groq' 
                    ? 'Get your API key from console.groq.com'
                    : 'Get your API key from makersuite.google.com'}
                </p>
              </div>

              <div className="flex justify-end gap-3 pt-4">
                <Button
                  variant="outline"
                  onClick={() => setShowSettings(false)}
                  className="bg-slate-800/50 border-slate-700/50 text-white hover:bg-slate-700/50"
                >
                  Cancel
                </Button>
                <Button
                  onClick={saveAPIConfig}
                  className="bg-gradient-to-r from-blue-600 to-blue-500 hover:from-blue-500 hover:to-blue-400 text-white shadow-lg shadow-blue-500/30"
                >
                  Save Configuration
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {showPromptDialog && (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
          <Card className="w-full max-w-3xl mx-4 bg-slate-900/95 backdrop-blur-xl border-slate-700/50 shadow-2xl">
            <CardContent className="p-8">
              <div className="flex justify-between items-center mb-6">
                <h2 className="text-2xl font-semibold text-white flex items-center gap-2">
                  <Sparkles className="w-6 h-6 text-blue-400" />
                  Enter Your Prompt
                </h2>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => {
                    setShowPromptDialog(false)
                    setPromptText('')
                  }}
                  className="text-slate-400 hover:text-white hover:bg-slate-800"
                  disabled={isLoading}
                >
                  <X className="w-5 h-5" />
                </Button>
              </div>
              <Textarea
                value={promptText}
                onChange={(e) => setPromptText(e.target.value)}
                placeholder="Type your prompt here..."
                className="min-h-40 bg-slate-800/50 border-slate-700/50 text-white placeholder-slate-500 mb-6 text-base backdrop-blur-sm resize-none"
                autoFocus
                disabled={isLoading}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                    handleSubmitPrompt()
                  }
                }}
              />
              <div className="flex justify-end gap-3">
                <Button
                  variant="outline"
                  onClick={() => {
                    setShowPromptDialog(false)
                    setPromptText('')
                  }}
                  className="bg-slate-800/50 border-slate-700/50 text-white hover:bg-slate-700/50"
                  disabled={isLoading}
                >
                  Cancel
                </Button>
                <Button
                  onClick={handleSubmitPrompt}
                  disabled={!promptText.trim() || isLoading}
                  className="bg-gradient-to-r from-blue-600 to-blue-500 hover:from-blue-500 hover:to-blue-400 text-white shadow-lg shadow-blue-500/30 min-w-32"
                >
                  {isLoading ? (
                    <>
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                      Processing...
                    </>
                  ) : (
                    <>
                      <Send className="w-4 h-4 mr-2" />
                      Submit
                    </>
                  )}
                </Button>
              </div>
              <p className="text-xs text-slate-400 mt-3">
                Press Cmd/Ctrl + Enter to submit
              </p>
            </CardContent>
          </Card>
        </div>
      )}

      <div
        ref={canvasRef}
        className="w-full h-full cursor-grab active:cursor-grabbing"
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
        onWheel={handleWheel}
      >
        <svg
          className="absolute inset-0 w-full h-full"
          style={{
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
            transformOrigin: 'center center',
            overflow: 'visible'
          }}
        >
          <defs>
            <filter id="glow" x="-50%" y="-50%" width="200%" height="200%">
              <feGaussianBlur stdDeviation="8" result="coloredBlur"/>
              <feMerge>
                <feMergeNode in="coloredBlur"/>
                <feMergeNode in="coloredBlur"/>
                <feMergeNode in="SourceGraphic"/>
              </feMerge>
            </filter>
            
            <radialGradient id="sunGradient">
              <stop offset="0%" stopColor="#fbbf24" />
              <stop offset="100%" stopColor="#f59e0b" />
            </radialGradient>
            
            <radialGradient id="planetGradient">
              <stop offset="0%" stopColor="#60a5fa" />
              <stop offset="100%" stopColor="#3b82f6" />
            </radialGradient>
            
            <radialGradient id="moonGradient">
              <stop offset="0%" stopColor="#94a3b8" />
              <stop offset="100%" stopColor="#64748b" />
            </radialGradient>
            
            <radialGradient id="usedMoonGradient">
              <stop offset="0%" stopColor="#475569" />
              <stop offset="100%" stopColor="#334155" />
            </radialGradient>
          </defs>
          
          <g transform={`translate(${canvasSize.width / 2}, ${canvasSize.height / 2})`}>
            {getOrbitRadii().map(radius => (
              <circle
                key={`orbit-${radius}`}
                cx="0"
                cy="0"
                r={radius}
                fill="none"
                stroke="#334155"
                strokeWidth="1"
                strokeDasharray="8 8"
                opacity="0.3"
              />
            ))}
            
            {edges.map(edge => {
              const sourceNode = nodes.find(n => n.id === edge.source)
              const targetNode = nodes.find(n => n.id === edge.target)
              if (!sourceNode || !targetNode) return null

              const path = drawOrbitPath(
                sourceNode.position.x,
                sourceNode.position.y,
                targetNode.position.x,
                targetNode.position.y
              )

              return (
                <g key={edge.id}>
                  {edge.isActive && (
                    <path
                      d={path}
                      fill="none"
                      stroke="#60a5fa"
                      strokeWidth="3"
                      opacity="0.3"
                      filter="url(#glow)"
                    />
                  )}
                  <path
                    d={path}
                    fill="none"
                    stroke={edge.isActive ? '#60a5fa' : '#334155'}
                    strokeWidth={edge.isActive ? '2' : '1'}
                    opacity={edge.isActive ? 0.8 : 0.3}
                    strokeLinecap="round"
                  />
                </g>
              )
            })}
            
            {nodes.map(node => {
              const gradient = node.type === 'sun' ? 'url(#sunGradient)' : 
                             node.type === 'planet' ? 'url(#planetGradient)' : 
                             node.isUsed ? 'url(#usedMoonGradient)' : 'url(#moonGradient)'
              
              return (
                <g key={node.id}>
                  {(node.type === 'sun' || (node.type === 'planet' && node.isActive)) && (
                    <circle
                      cx={node.position.x}
                      cy={node.position.y}
                      r={node.radius + 10}
                      fill={node.type === 'sun' ? '#fbbf24' : '#60a5fa'}
                      opacity="0.2"
                      filter="url(#glow)"
                    />
                  )}
                  
                  <circle
                    cx={node.position.x}
                    cy={node.position.y}
                    r={node.radius}
                    fill={gradient}
                    stroke={node.type === 'moon' && !node.content ? '#475569' : 'none'}
                    strokeWidth="2"
                    strokeDasharray={node.type === 'moon' && !node.content ? '4 4' : 'none'}
                    className={node.isLocked || node.isUsed || node.type === 'planet' ? 'cursor-default' : 'cursor-pointer'}
                    style={{ opacity: node.isUsed ? 0.5 : 1 }}
                    onClick={() => {
                      if (node.type === 'moon') {
                        handleMoonClick(node)
                      } else if (!node.isLocked && node.type !== 'planet') {
                        handleNodeClick(node.id)
                      }
                    }}
                  />
                </g>
              )
            })}
          </g>
        </svg>

        <svg
          className="absolute inset-0 w-full h-full pointer-events-none"
          style={{
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
            transformOrigin: 'center center',
            overflow: 'visible'
          }}
        >
          <g transform={`translate(${canvasSize.width / 2}, ${canvasSize.height / 2})`}>
            {nodes.map(node => {
              const textSize = node.type === 'sun' ? 14 : node.type === 'planet' ? 12 : 11
              const padding = node.type === 'planet' ? 10 : 8
              
              return (
                <foreignObject
                  key={`text-${node.id}`}
                  x={node.position.x - node.radius + padding}
                  y={node.position.y - node.radius + padding}
                  width={(node.radius - padding) * 2}
                  height={(node.radius - padding) * 2}
                  className="pointer-events-auto"
                  style={{ overflow: 'visible' }}
                  onClick={() => {
                    if (node.type === 'moon') {
                      handleMoonClick(node)
                    } else if (!node.isLocked && node.type !== 'planet') {
                      handleNodeClick(node.id)
                    }
                  }}
                  onMouseEnter={(e) => {
                    if (((node.type === 'moon' && node.content && !node.isUsed) || node.type === 'planet')) {
                      handleNodeHover(node.id, e.clientX, e.clientY)
                    }
                  }}
                  onMouseMove={(e) => {
                    if (((node.type === 'moon' && node.content && !node.isUsed) || node.type === 'planet') && hoveredNode === node.id) {
                      setTooltipPosition({ x: e.clientX, y: e.clientY })
                    }
                  }}
                  onMouseLeave={() => {
                    if (node.type === 'moon' || node.type === 'planet') {
                      handleNodeHover(null)
                    }
                  }}
                >
                  <div
                    className="w-full h-full flex items-center justify-center"
                    style={{
                      cursor: node.isLocked || node.isUsed || node.type === 'planet' ? 'default' : 'pointer',
                      opacity: node.isUsed ? 0.5 : 1
                    }}
                  >
                    <div
                      className="text-white font-medium text-center overflow-hidden"
                      style={{
                        fontSize: `${textSize}px`,
                        lineHeight: '1.4',
                        maxWidth: '100%',
                        maxHeight: '100%',
                        display: '-webkit-box',
                        WebkitLineClamp: node.type === 'planet' ? 6 : 3,
                        WebkitBoxOrient: 'vertical',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        wordBreak: 'break-word'
                      }}
                    >
                      {node.content || (node.type === 'moon' && (
                        <span className="flex items-center justify-center gap-1 opacity-60">
                          <Plus className="w-3 h-3" />
                          Custom
                        </span>
                      ))}
                    </div>
                  </div>
                </foreignObject>
              )
            })}
          </g>
        </svg>
      </div>

      <div className="absolute bottom-6 left-6 bg-slate-900/90 backdrop-blur-xl rounded-2xl p-5 text-sm text-slate-300 max-w-xs border border-slate-700/50 shadow-2xl">
        <div className="font-semibold mb-3 text-white flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-amber-400" />
          Conversation Explorer
        </div>
        <div className="space-y-2 text-xs leading-relaxed">
          <p className="flex items-center gap-2">
            <span className="w-3 h-3 rounded-full bg-gradient-to-br from-amber-400 to-amber-600"></span>
            Center: Click to start
          </p>
          <p className="flex items-center gap-2">
            <span className="w-3 h-3 rounded-full bg-gradient-to-br from-blue-400 to-blue-600"></span>
            Blue circles: AI responses
          </p>
          <p className="flex items-center gap-2">
            <span className="w-3 h-3 rounded-full bg-gradient-to-br from-slate-400 to-slate-600"></span>
            Gray circles: Follow-ups
          </p>
          <p className="mt-3 text-slate-400">
            Click the yellow sun to begin! Configure your API key in settings first.
          </p>
        </div>
      </div>
    </div>
  )
}

// END OF FILE