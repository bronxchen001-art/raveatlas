import {createRoot} from 'react-dom/client'
import Atlas from '../app/atlas'
import {today} from '../lib/radar'
import '../app/globals.css'

createRoot(document.getElementById('main')).render(<Atlas date={today()}/>)
