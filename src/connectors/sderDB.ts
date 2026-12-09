import { DeleteResult, Filter, MongoClient, ObjectId, Sort, WithoutId } from 'mongodb'
import { NotFound, UnexpectedError } from '../services/error'
import { MONGO_DB_URL } from '../config/env'
import {
  Affaire as AffairePayload,
  CodeNac as CodeNacPayload,
  CodeJurisdiction as CodeJurisdictionPayload,
  Decision as DecisionPayload,
  DocumentAssocie as DocumentAssociePayload,
  UnIdentifiedDecision as UnIdentifiedDecisionPayload
} from '@dbsder-api-types'
import { IdParse } from '../utils/serializeId'

const client = new MongoClient(MONGO_DB_URL, { directConnection: true })

async function dbConnect() {
  const db = client.db()
  await client.connect()
  return db
}

//####################################################################
// Codenac
//####################################################################

type CodeNac = IdParse<CodeNacPayload, '_id'>

export async function findCodeNac(
  filters: Filter<CodeNac>,
  idNac?: ObjectId
): Promise<CodeNac | null> {
  const db = await dbConnect()
  const filter: Filter<CodeNac> = idNac ? { _id: idNac } : filters
  return db.collection<CodeNac>('codenacs').findOne(filter)
}

export async function findAllCodeNac() {
  const db = await dbConnect()
  return db.collection<CodeNac>('codenacs').find().toArray()
}

export async function updateNacById(
  _id: ObjectId,
  updateFields: Partial<CodeNac>
): Promise<CodeNac> {
  const db = await dbConnect()
  const codeNacWithId = await db
    .collection<CodeNac>('codenacs')
    .findOneAndUpdate({ _id }, { $set: updateFields }, { returnDocument: 'after' })
  if (!codeNacWithId)
    throw new UnexpectedError('The update behave like there were no document and cannot update')
  return codeNacWithId
}

export async function createNAC(codeNac: WithoutId<Partial<CodeNac>>): Promise<Partial<CodeNac>> {
  const db = await dbConnect()
  codeNac.dateDebutValidite = new Date()
  const codeNacWithId = await db
    .collection<WithoutId<Partial<CodeNac>>>('codenacs')
    .insertOne(codeNac)
  if (!codeNacWithId.acknowledged || !codeNacWithId.insertedId) {
    throw new UnexpectedError('Insert behave like there were no document and cannot create')
  }
  return { ...codeNac, _id: codeNacWithId.insertedId }
}

export async function findEveryValidCodeNAC(filters: Filter<CodeNac>): Promise<CodeNac[]> {
  const db = await dbConnect()
  return db.collection<CodeNac>('codenacs').find(filters).toArray()
}

export async function findValidCodeNAC(codeNac: CodeNac['codeNAC']): Promise<CodeNac | null> {
  const db = await dbConnect()
  const codenac = db.collection<CodeNac>('codenacs').findOne({
    codeNAC: codeNac,
    dateDebutValidite: { $lte: new Date() },
    $or: [{ dateFinValidite: null }, { dateFinValidite: { $gte: new Date() } }]
  })

  return codenac
}

export async function findEveryByNAC(codeNac: CodeNac['codeNAC']): Promise<CodeNac[]> {
  const db = await dbConnect()
  const codenac = db
    .collection<CodeNac>('codenacs')
    .find({
      codeNAC: codeNac
    })
    .toArray()
  return codenac
}

//soft delete
export async function deleteCodeNAC(codeNac: CodeNac['codeNAC']): Promise<CodeNac> {
  const db = await dbConnect()
  const now = new Date()
  const updatedCodeNacStatus: Partial<CodeNac> = {
    dateFinValidite: now,
    codeUsageNonConseille: true
  }
  const codeNacWithId = await db
    .collection<CodeNac>('codenacs')
    .findOneAndUpdate(
      { codeNAC: codeNac, dateFinValidite: null },
      { $set: updatedCodeNacStatus },
      { returnDocument: 'after' }
    )
  if (!codeNacWithId) {
    throw new NotFound(`Le code NAC ${codeNac} n'existe pas.`)
  }
  return codeNacWithId
}

export async function findEveryNACBySubChapter(
  code: CodeNac['sousChapitre']['code']
): Promise<CodeNac[]> {
  const db = await dbConnect()
  const findEveryNACSubChapter = await db
    .collection<CodeNac>('codenacs')
    .find({
      'sousChapitre.code': code
    })
    .toArray()
  return findEveryNACSubChapter
}

//####################################################################
// Decision
//####################################################################

type Decision = IdParse<DecisionPayload, '_id'>
type UnIdentifiedDecision = UnIdentifiedDecisionPayload

export async function findAndReplaceDecision(
  decisionFilters: Filter<UnIdentifiedDecision>,
  decision: UnIdentifiedDecision
): Promise<Decision> {
  const db = await dbConnect()
  const decisionWithId = await db
    .collection<UnIdentifiedDecision>('decisions')
    .findOneAndReplace(decisionFilters, decision, { upsert: true, returnDocument: 'after' })
  if (!decisionWithId)
    throw new UnexpectedError('Upsert behave like there were no document and cannot create')
  return decisionWithId
}

export async function findAndUpdateDecision(
  decisionFilters: Filter<UnIdentifiedDecision>,
  decision: Partial<UnIdentifiedDecision>
): Promise<Decision | null> {
  const db = await dbConnect()
  const decisionWithId = await db
    .collection<UnIdentifiedDecision>('decisions')
    .findOneAndUpdate(decisionFilters, { $set: decision }, { returnDocument: 'after' })
  return decisionWithId
}

export async function findDecision(filters: Filter<Decision>): Promise<Decision | null> {
  const db = await dbConnect()
  return db.collection<Decision>('decisions').findOne(filters)
}

export async function deleteDecision(filters: Filter<Decision>): Promise<DeleteResult> {
  const db = await dbConnect()
  return db.collection<Decision>('decisions').deleteOne(filters)
}

export async function findDecisions(
  filters: Filter<Decision>,
  pageFilters: Filter<Decision> = {},
  sort?: Sort,
  limit?: number
) {
  const db = await dbConnect()
  const length = await db.collection<Decision>('decisions').countDocuments(filters)
  const decisions = await db
    .collection<Decision>('decisions')
    .find({ ...filters, ...pageFilters })
    .sort(sort ?? { _id: -1 })
    .limit(limit ?? 50)
    .toArray()
  return { length, decisions }
}

export type Page = { limit?: number } & (
  | { searchBefore: ObjectId }
  | { searchAfter: ObjectId }
  | object
)
export type PaginatedDecisions = {
  decisions: Decision[]
  previousCursor?: ObjectId
  nextCursor?: ObjectId
  totalDecisions: number
}

export async function findDecisionsWithPagination(
  filters: Filter<Decision>,
  page: Page,
  findDecisionsFunction = findDecisions // used to test
): Promise<PaginatedDecisions> {
  const pageFilters =
    'searchBefore' in page
      ? { _id: { $gte: page.searchBefore } }
      : 'searchAfter' in page
        ? { _id: { $lte: page.searchAfter } }
        : {}

  const { decisions, length } = await findDecisionsFunction(
    filters,
    pageFilters,
    undefined,
    page.limit
  )

  const firstDecision = decisions[0]
  const lastDecision = decisions[decisions.length - 1]

  const [decisionBefore] = firstDecision
    ? (await findDecisionsFunction(filters, { _id: { $gt: firstDecision._id } }, { _id: 1 }, 1))
        .decisions
    : []
  const [decisionAfter] = lastDecision
    ? (await findDecisionsFunction(filters, { _id: { $lt: lastDecision._id } }, { _id: -1 }, 1))
        .decisions
    : []

  return {
    decisions,
    totalDecisions: length,
    previousCursor: decisionBefore?._id,
    nextCursor: decisionAfter?._id
  }
}

//####################################################################
// Affaire
//####################################################################

type Affaire = IdParse<AffairePayload, '_id' | 'decisionIds' | 'documentAssocieIds'>

export async function createAffaire(affaire: WithoutId<Affaire>): Promise<Affaire> {
  const db = await dbConnect()
  const affaireWithId = await db.collection<WithoutId<Affaire>>('affaires').insertOne(affaire)
  if (!affaireWithId.acknowledged || !affaireWithId.insertedId) {
    throw new UnexpectedError('Insert behave like there were no document and cannot create')
  }
  return { ...affaire, _id: affaireWithId.insertedId }
}

export async function updateAffaireById(
  _id: ObjectId,
  updateFields: Partial<Affaire>
): Promise<Affaire> {
  const db = await dbConnect()
  const affaireWithId = await db
    .collection<Affaire>('affaires')
    .findOneAndUpdate({ _id }, { $set: updateFields }, { returnDocument: 'after' })
  if (!affaireWithId)
    throw new UnexpectedError('The update behave like there were no document and cannot update')
  return affaireWithId
}

export async function findAffaire(filter: Filter<Affaire>): Promise<Affaire[] | null> {
  const db = await dbConnect()
  return db.collection<Affaire>('affaires').find(filter).toArray()
}

//####################################################################
// document associé
//####################################################################

type DocumentAssocie = IdParse<DocumentAssociePayload, '_id' | 'decisionId'>

export async function createDocumentAssocie(
  documentAssocie: WithoutId<DocumentAssocie>
): Promise<DocumentAssocie> {
  const db = await dbConnect()
  const documentAssocieWithId = await db
    .collection<WithoutId<DocumentAssocie>>('documentassocies')
    .insertOne(documentAssocie)
  if (!documentAssocieWithId.acknowledged || !documentAssocieWithId.insertedId) {
    throw new UnexpectedError('Insert behave like there were no documentAssocie created')
  }
  return { ...documentAssocie, _id: documentAssocieWithId.insertedId }
}

export async function updateDocumentAssocieById(
  _id: ObjectId,
  updateFields: Partial<DocumentAssocie>
): Promise<DocumentAssocie> {
  const db = await dbConnect()
  const documentAssocieWithId = await db
    .collection<DocumentAssocie>('documentassocies')
    .findOneAndUpdate({ _id }, { $set: updateFields }, { returnDocument: 'after' })
  if (!documentAssocieWithId)
    throw new UnexpectedError(
      'The update behave like there were no documentAssocie and cannot update'
    )
  return documentAssocieWithId
}

export async function findDocumentAssocie(
  filter: Filter<DocumentAssocie>
): Promise<DocumentAssocie[] | null> {
  const db = await dbConnect()
  return db.collection<DocumentAssocie>('documentassocies').find(filter).toArray()
}

//####################################################################
// CodeJurisdiction
//####################################################################

type CodeJurisdiction = IdParse<CodeJurisdictionPayload, '_id'>

export async function findCodeJurisdiction(
  filters: Filter<CodeJurisdiction>
): Promise<CodeJurisdiction | null> {
  const db = await dbConnect()
  return db.collection<CodeJurisdiction>('codejurisdictions').findOne(filters)
}
