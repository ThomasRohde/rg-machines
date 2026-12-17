import {scenes} from '../src/collection'
import {breakfast,room} from '../src/physics/examples'

// Keep the headless hardware comparison and the CPU regression on the
// same menu, including the two starting machines outside the collection.
export const examples=[{slug:'table',build:breakfast},{slug:'room',build:room},...scenes]
