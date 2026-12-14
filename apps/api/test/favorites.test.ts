import { describe, expect, it } from 'vitest'
import { api, bearer, createClient, createOwner } from './helpers.js'

/** Creates a business and returns its link (slug). */
async function createBusiness(name: string) {
  const { token } = await createOwner(name)
  return (await api().get('/owner/establishment').set(bearer(token))).body.establishment.slug as string
}

const favoriteNames = async (token: string) =>
  (await api().get('/favorites').set(bearer(token)).expect(200)).body.establishments.map(
    (e: { name: string }) => e.name,
  )

describe('favoritos', () => {
  it('favorita, lista (mais recente primeiro) e remove', async () => {
    const { token } = await createClient()
    const a = await createBusiness('Barbearia A')
    const b = await createBusiness('Salão B')

    expect(await favoriteNames(token)).toEqual([])

    await api().put(`/favorites/${a}`).set(bearer(token)).expect(204)
    await api().put(`/favorites/${b}`).set(bearer(token)).expect(204)
    expect(await favoriteNames(token)).toEqual(['Salão B', 'Barbearia A'])

    const list = await api().get('/favorites').set(bearer(token)).expect(200)
    expect(list.body.establishments[0]).toMatchObject({ slug: b, name: 'Salão B', logoUrl: null })
    expect(list.body.establishments[0].id).toBeUndefined()

    await api().delete(`/favorites/${b}`).set(bearer(token)).expect(204)
    expect(await favoriteNames(token)).toEqual(['Barbearia A'])
  })

  it('favoritar duas vezes não duplica, e remover o que não está favoritado não dá erro', async () => {
    const { token } = await createClient()
    const a = await createBusiness('Barbearia A')

    await api().put(`/favorites/${a}`).set(bearer(token)).expect(204)
    await api().put(`/favorites/${a}`).set(bearer(token)).expect(204)
    expect(await favoriteNames(token)).toEqual(['Barbearia A'])

    await api().delete(`/favorites/${a}`).set(bearer(token)).expect(204)
    await api().delete(`/favorites/${a}`).set(bearer(token)).expect(204)
    expect(await favoriteNames(token)).toEqual([])
  })

  it('estabelecimento que não existe dá 404', async () => {
    const { token } = await createClient()
    const res = await api().put('/favorites/nao-existe').set(bearer(token)).expect(404)
    expect(res.body.message).toBe('Estabelecimento não encontrado')
  })

  it('continua favoritado depois que o dono troca o link', async () => {
    const { token } = await createClient()
    const owner = await createOwner('Barbearia A')
    const slug = (await api().get('/owner/establishment').set(bearer(owner.token))).body.establishment.slug as string

    await api().put(`/favorites/${slug}`).set(bearer(token)).expect(204)
    await api().patch('/owner/establishment').set(bearer(owner.token)).send({ slug: 'novo-link' }).expect(200)

    const list = await api().get('/favorites').set(bearer(token)).expect(200)
    expect(list.body.establishments.map((e: { slug: string }) => e.slug)).toEqual(['novo-link'])
  })

  it('um cliente não vê os favoritos de outro', async () => {
    const ana = await createClient()
    const bia = await createClient()
    const a = await createBusiness('Barbearia A')

    await api().put(`/favorites/${a}`).set(bearer(ana.token)).expect(204)
    expect(await favoriteNames(ana.token)).toEqual(['Barbearia A'])
    expect(await favoriteNames(bia.token)).toEqual([])

    // Bia removing doesn't touch Ana's favorite
    await api().delete(`/favorites/${a}`).set(bearer(bia.token)).expect(204)
    expect(await favoriteNames(ana.token)).toEqual(['Barbearia A'])
  })

  it('recusa quem não está logado e quem é dono', async () => {
    const a = await createBusiness('Barbearia A')
    const owner = await createOwner('Outra')

    await api().get('/favorites').expect(401)
    await api().put(`/favorites/${a}`).expect(401)
    await api().get('/favorites').set(bearer(owner.token)).expect(403)
    await api().put(`/favorites/${a}`).set(bearer(owner.token)).expect(403)
  })
})
