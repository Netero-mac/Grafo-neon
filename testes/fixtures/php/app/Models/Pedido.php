<?php
namespace App\Models;

use App\Services\Orcamento;

class Pedido
{
    public function total(Orcamento $orcamento)
    {
        return $orcamento;
    }
}
