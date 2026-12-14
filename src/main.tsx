import { createRoot } from 'react-dom/client'
import { Application } from './app'
import { Workshop } from './workshop'

const root = createRoot(document.getElementById('root')!)
void Workshop.start().then(workshop=>root.render(<Application s={workshop}/>))
