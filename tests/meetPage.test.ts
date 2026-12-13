import { describe, expect, it } from 'vitest'
import { chromeUserAgent, nextStep, type JoinProgress, type MeetPage } from '../src/main/domain/meetPage'

const page = (over: Partial<MeetPage> = {}): MeetPage => ({
  buttons: [],
  nameInput: false,
  nameValue: '',
  text: '',
  participants: 0,
  ...over
})
const fresh: JoinProgress = { guest: false, typed: false, asked: false, joined: false }

describe('chromeUserAgent', () => {
  it('drops the Electron and app tokens and keeps what Chrome sends', () => {
    const electron =
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) anduril-proxy/0.1.0 Chrome/140.0.7339.41 Electron/38.1.0 Safari/537.36'
    expect(chromeUserAgent(electron)).toBe(
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.7339.41 Safari/537.36'
    )
  })
})

describe('nextStep', () => {
  it('joins as a guest, types the name, then asks to join', () => {
    expect(nextStep(page({ buttons: ['Continuar como invitado', 'Ayuda'] }), fresh)).toEqual({ kind: 'guest' })
    const named = { ...fresh, guest: true }
    expect(nextStep(page({ buttons: ['Solicitar unirse'], nameInput: true }), named)).toEqual({ kind: 'type' })
    expect(nextStep(page({ buttons: ['Solicitar unirse'], nameInput: true, nameValue: 'Anduril' }), { ...named, typed: true })).toEqual({
      kind: 'ask',
      label: 'Solicitar unirse'
    })
  })

  it('asks to join straight away with an account, in Spanish or English', () => {
    expect(nextStep(page({ buttons: ['Unirse ahora'] }), fresh)).toEqual({ kind: 'ask', label: 'Unirse ahora' })
    expect(nextStep(page({ buttons: ['Ask to join'] }), fresh)).toEqual({ kind: 'ask', label: 'Ask to join' })
  })

  it('does not ask before the name is typed, nor twice', () => {
    expect(nextStep(page({ buttons: ['Solicitar unirse'], nameInput: true }), { ...fresh, typed: true })).toEqual({ kind: 'wait' })
    expect(nextStep(page({ buttons: ['Solicitar unirse'] }), { ...fresh, asked: true })).toEqual({ kind: 'wait' })
  })

  it('is in the call once the hang-up button shows', () => {
    expect(nextStep(page({ buttons: ['mic_off', 'call_end'] }), { ...fresh, asked: true })).toEqual({ kind: 'in-call' })
    expect(nextStep(page({ buttons: ['call_end'] }), { ...fresh, joined: true })).toEqual({ kind: 'in-call' })
  })

  it('sees the call end, and tells when the bot was removed', () => {
    const inCall = { ...fresh, asked: true, joined: true }
    expect(nextStep(page({ text: 'Abandonaste la reunión', buttons: ['Volver a unirse'] }), inCall)).toEqual({
      kind: 'ended',
      removed: false
    })
    expect(nextStep(page({ text: 'Alguien te quitó de la reunión' }), inCall)).toEqual({ kind: 'ended', removed: true })
    expect(nextStep(page({ text: 'You have been removed from the meeting' }), inCall)).toEqual({ kind: 'ended', removed: true })
  })

  it('tells a refused request from a call Meet will not open', () => {
    expect(nextStep(page({ text: 'Alguien de la llamada rechazó tu solicitud para unirte' }), { ...fresh, asked: true })).toEqual({
      kind: 'refused',
      asked: true
    })
    expect(nextStep(page({ text: "You can't join this video call" }), fresh)).toEqual({ kind: 'refused', asked: false })
  })

  it('waits while nothing it knows shows', () => {
    expect(nextStep(page({ buttons: ['Ayuda'] }), fresh)).toEqual({ kind: 'wait' })
  })
})
