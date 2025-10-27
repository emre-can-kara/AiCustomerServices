import CustomerSupportChat from './components/CustomerSupportChat.jsx';
import './App.css';

function App() {
  return (
    <div className="App">
      <header className="App-header">
        <h1>Suspension Parts Store</h1>
        <p>Customer Support AI Assistant</p>
      </header>
      
      <main className="App-main">
        <CustomerSupportChat />
      </main>
      
      <footer className="App-footer">
        <p>Demo of AI-powered customer support system with semantic matching</p>
      </footer>
    </div>
  );
}

export default App;
