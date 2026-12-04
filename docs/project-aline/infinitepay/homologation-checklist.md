# Preparação da homologação InfinitePay

Aline deve habilitar Checkout Integrado nas Configurações do Checkout da sua conta. A homologação requer a InfiniteTag, a chave de API criada nessa conta, aceite da apresentação Pix e cartão, política de cartão, configuração do sinal e um endpoint HTTPS autorizado. A chave deve entrar no arquivo de segredos privado pelo operador autorizado. A conexão do tenant conserva somente a referência à credencial.

O provedor não documenta Sandbox. O botão de teste cria um link real. Uma ordem futura precisa de autorização específica do fundador e da titular para usar a conta e realizar qualquer pagamento. Nesta execução, a validação usa transporte simulado. [Documentação oficial](https://www.infinitepay.io/checkout-documentacao)
