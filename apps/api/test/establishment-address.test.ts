import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { prisma } from '../src/lib/prisma.js'
import { api, bearer, createOwner } from './helpers.js'

const FULL = {
  zipCode: '80010-000',
  street: 'Rua Luiz Delfino',
  number: '123',
  complement: 'Sala 2',
  neighborhood: 'Centro',
  city: 'Curitiba',
  state: 'pr',
}

const slugOf = async (token: string) =>
  (await api().get('/owner/establishment').set(bearer(token)).expect(200)).body.establishment.slug as string

describe('endereço do estabelecimento', () => {
  it('salva o endereço completo e a página pública recebe os campos', async () => {
    const { token } = await createOwner()

    const res = await api().patch('/owner/establishment').set(bearer(token)).send(FULL).expect(200)
    expect(res.body.establishment).toMatchObject({
      zipCode: '80010000',
      street: 'Rua Luiz Delfino',
      number: '123',
      complement: 'Sala 2',
      neighborhood: 'Centro',
      city: 'Curitiba',
      state: 'PR',
    })

    const page = await api().get(`/public/establishments/${await slugOf(token)}`).expect(200)
    expect(page.body.establishment).toMatchObject({
      street: 'Rua Luiz Delfino',
      number: '123',
      complement: 'Sala 2',
      neighborhood: 'Centro',
      city: 'Curitiba',
      state: 'PR',
      zipCode: '80010000',
      // Campo antigo, montado, para apps instalados antes da mudança
      address: 'Rua Luiz Delfino, 123 - Sala 2',
    })
    expect(page.body.establishment).not.toHaveProperty('addressLegacy')
  })

  it('recusa endereço sem número (e os outros obrigatórios)', async () => {
    const { token } = await createOwner()

    const res = await api()
      .patch('/owner/establishment')
      .set(bearer(token))
      .send({ ...FULL, number: '  ' })
      .expect(400)
    expect(res.body.fieldErrors).toEqual({ number: 'Informe o número' })

    // Para o estabelecimento, até o endereço todo vazio é recusado
    const empty = await api()
      .patch('/owner/establishment')
      .set(bearer(token))
      .send({ zipCode: '', street: '', number: '', complement: '', neighborhood: '', city: '', state: '' })
      .expect(400)
    expect(Object.keys(empty.body.fieldErrors).sort()).toEqual(
      ['city', 'neighborhood', 'number', 'state', 'street', 'zipCode'],
    )
  })

  it('o complemento é opcional; mudar outra coisa não mexe no endereço', async () => {
    const { token } = await createOwner()
    await api().patch('/owner/establishment').set(bearer(token)).send({ ...FULL, complement: '' }).expect(200)

    const res = await api().patch('/owner/establishment').set(bearer(token)).send({ description: 'Oi' }).expect(200)
    expect(res.body.establishment).toMatchObject({ street: 'Rua Luiz Delfino', number: '123', complement: null })
  })
})

// ─── A migração dos endereços antigos ────────────────────

/** O trecho da migração que separa o texto antigo (o mesmo SQL que rodou no banco). */
function splitLegacySql(): string {
  const dir = path.resolve('prisma/migrations')
  const folder = readdirSync(dir).find((name) => name.endsWith('_establishment_address_fields'))!
  const sql = readFileSync(path.join(dir, folder, 'migration.sql'), 'utf8')
  const start = sql.indexOf('-- split-legacy-address:start')
  const end = sql.indexOf('-- split-legacy-address:end')
  expect(start).toBeGreaterThan(-1)
  return sql.slice(start, end)
}

/** Estabelecimento como estava antes: rua, número e complemento num texto só. */
async function legacyEstablishment(text: string) {
  const { token } = await createOwner()
  const slug = await slugOf(token)
  await prisma.establishment.update({
    where: { slug },
    data: { addressLegacy: text, street: null, number: null, complement: null, neighborhood: null, city: 'Curitiba', state: 'PR' },
  })
  return slug
}

const fieldsOf = (slug: string) =>
  prisma.establishment.findUniqueOrThrow({
    where: { slug },
    select: { street: true, number: true, complement: true, addressLegacy: true },
  })

describe('migração: rua, número e complemento separados', () => {
  it('separa quando o formato é claro e mantém o texto inteiro quando não é', async () => {
    const standard = await legacyEstablishment('Rua Luiz Delfino, 123 - Sala 2')
    const noComplement = await legacyEstablishment('  Av. Brasil, 1500A ')
    const withoutNumber = await legacyEstablishment('Estrada Velha, s/n - Fundos')
    const noComma = await legacyEstablishment('Rua das Flores 100')
    const ambiguous = await legacyEstablishment('Rua A, 10, Centro')

    await prisma.$executeRawUnsafe(splitLegacySql())

    expect(await fieldsOf(standard)).toEqual({
      street: 'Rua Luiz Delfino',
      number: '123',
      complement: 'Sala 2',
      addressLegacy: 'Rua Luiz Delfino, 123 - Sala 2', // o texto original continua guardado
    })
    expect(await fieldsOf(noComplement)).toMatchObject({ street: 'Av. Brasil', number: '1500A', complement: null })
    expect(await fieldsOf(withoutNumber)).toMatchObject({ street: 'Estrada Velha', number: 's/n', complement: 'Fundos' })
    // Sem formato claro: o texto inteiro vai para a rua e o número fica vazio (nada se perde)
    expect(await fieldsOf(noComma)).toMatchObject({ street: 'Rua das Flores 100', number: null, complement: null })
    expect(await fieldsOf(ambiguous)).toMatchObject({ street: 'Rua A, 10, Centro', number: null, complement: null })

    // Nenhum endereço some da página pública
    const page = await api().get(`/public/establishments/${noComma}`).expect(200)
    expect(page.body.establishment).toMatchObject({ street: 'Rua das Flores 100', address: 'Rua das Flores 100' })
  })

  it('não mexe em quem já tem os campos novos nem em quem não tinha endereço', async () => {
    const { token } = await createOwner()
    await api().patch('/owner/establishment').set(bearer(token)).send(FULL).expect(200)
    const filled = await slugOf(token)
    await prisma.establishment.update({ where: { slug: filled }, data: { addressLegacy: 'Outro texto, 1' } })
    const { token: emptyToken } = await createOwner()
    const empty = await slugOf(emptyToken)

    await prisma.$executeRawUnsafe(splitLegacySql())

    expect(await fieldsOf(filled)).toMatchObject({ street: 'Rua Luiz Delfino', number: '123' })
    expect(await fieldsOf(empty)).toEqual({ street: null, number: null, complement: null, addressLegacy: null })
  })
})
